# Thử cho 50 UAV bay cùng lúc trên K3s và AWS Fargate

[lazy128](https://github.com/lazy128) · 24/12/2026 · Cloud Computing / MQTT / Kubernetes

Có một con số mình cứ nhìn đi nhìn lại khi tổng hợp kết quả bài tập lớn môn Điện toán đám mây. Chạy 2 worker trên AWS, cả hệ thống nhận được khoảng 485 bản tin mỗi giây. Tăng gấp đôi số worker, đo lại được… 487.

Vậy thêm 2 worker để làm gì?

Để giải thích vụ này, mình quay lại cái màn hình tụi mình dùng để demo trước.

![Bản đồ hiển thị 50 UAV xếp thành vòng tròn quanh khu vực Phú Thọ](images/ui_operations_map.png)

*50 chiếc đang bay theo đội hình tròn. Chọn STRESS-001 ở bên phải là xem được cả pin, độ cao và lệnh gần nhất mà nó đã xử lý.*

## Một vòng tròn trên bản đồ

Đây là 50 UAV mô phỏng. Tụi mình viết simulator bằng Python để mỗi chiếc tự gửi tọa độ, vận tốc, độ cao, pin… về hệ thống qua MQTT. Nhờ vậy lúc cần test tải, mình chỉ việc đổi hai biến môi trường. Còn kiếm đâu ra 50 chiếc drone để bay thử thì mình chịu :))

Ở chế độ bình thường, 5 chiếc gửi mỗi giây một lần. Đến lúc test, tụi mình tăng lên 50 chiếc và rút khoảng cách giữa hai lần gửi xuống còn 0,1 giây. Số chấm trên bản đồ tăng 10 lần, còn lượng dữ liệu dự kiến đổ về backend tăng **100 lần**.

Có hai việc mình muốn làm với cùng một bản tin. Mở bản đồ lên thì cần biết chiếc UAV đang ở đâu. Nhưng nếu nó vừa bay ra khỏi vùng cho phép rồi quay vào, nhìn mỗi vị trí hiện tại coi như chẳng thấy chuyện gì xảy ra. Lúc đó phải tua lại đường bay.

![Giao diện xem lại hành trình của STRESS-001 với thanh tua và thông số tại từng mốc](images/ui_replay.png)

*Kéo thanh thời gian về đầu chuyến bay, pin của STRESS-001 lúc này còn 90,5%. Có thể chọn đọc từ TimescaleDB hoặc bản đã lưu trên MinIO.*

## Một bản tin đi qua những đâu?

Lấy luôn STRESS-001 làm ví dụ. Simulator gửi dữ liệu lên topic `uav/STRESS-001/telemetry`. EMQX nhận bản tin rồi chuyển cho một worker xử lý. Trên cụm K3s, đường đi của dữ liệu trông như sau.

```text
Simulator ── MQTT ──▶ EMQX ──▶ Worker
                                 ├──▶ Redis        Vị trí mới nhất
                                 └──▶ TimescaleDB  Lịch sử bay

Dashboard ── HTTP ──▶ FastAPI ──▶ Redis / TimescaleDB / MinIO
```

Với Redis, mỗi UAV có một key riêng, chẳng hạn `uav:latest:STRESS-001`. Bản tin mới tới thì worker cập nhật lại key đó. Còn với TimescaleDB, worker gom các điểm bay vào hàng đợi rồi ghi theo lô. Cấu hình mặc định là 200 dòng hoặc 0,5 giây, tùy điều kiện nào đến trước.

Có một chi tiết trong cấu hình MQTT mà mình thấy đáng chú ý nhất khi chạy nhiều worker.

```text
$share/workers/uav/+/telemetry
```

Dấu `+` khớp với ID của từng chiếc. Phần thú vị nằm ở `$share/workers`. Nếu cả 4 worker cùng subscribe theo kiểu thông thường vào `uav/+/telemetry`, một bản tin có thể được chuyển đến cả 4. Trong khi đó, tụi mình chỉ cần một worker nhận việc ghi điểm bay ấy.

Với shared subscription, EMQX chọn một thành viên trong nhóm để chuyển bản tin. Đến lúc đo trên AWS, từng worker nhận khoảng 121–122 bản tin/giây. Cộng cả 4 lại thì ra đúng con số gần 487 ở đầu bài.

## Chạy thử trên laptop

Tụi mình dựng một cụm K3s một node bằng k3d trên Docker Desktop. API và worker chạy thành hai Deployment riêng. Cả hai đều được phép tăng từ 2 lên tối đa 5 pod, với mục tiêu CPU bằng 60% mức request của mỗi pod.

Để chuyển sang tải cao và theo dõi HPA, mình dùng hai lệnh này trên cụm đã cài sẵn các service của đồ án.

```sh
kubectl -n uav-system set env deploy/uav-simulator \
  SIMULATOR_MODE=stress NUM_UAVS=50 PUBLISH_INTERVAL=0.1

kubectl -n uav-system get hpa -w
```

Sau khoảng **55 giây**, cả 5 pod worker đã Ready. Phía API vẫn chỉ có 2 pod. Cũng hợp lý, vì lúc này mình vừa tăng số UAV gửi dữ liệu chứ có mở thêm cái dashboard nào đâu.

![Grafana hiển thị 5 worker, 2 API và đồ thị số bản tin MQTT mỗi giây](images/grafana_overview.png)

*Dashboard Grafana của dự án. Mình hay nhìn hai ô cạnh nhau ở hàng giữa để xem tốc độ nhận bản tin và thời gian ghi một lô xuống database.*

Hạ tải về 5 chiếc thì mất khoảng 109 giây để số worker trở về 2. Thành ra nếu vừa đổi cấu hình xong đã chạy lượt tiếp theo, rất có thể mình đang đo 5 chiếc UAV với cả 5 worker của lượt trước. Ở lần đo lại, tụi mình đợi số pod về 2 rồi chờ thêm 30 giây mới bắt đầu lấy mẫu.

## Vì sao tụi mình chọn kiến trúc này?

Thử đóng hết các tab đang mở bản đồ. Cả 50 chiếc vẫn bay, vẫn gửi dữ liệu và lát nữa mở lại mình vẫn muốn xem được đoạn vừa rồi. Đó là lý do tụi mình tách hẳn phần nhận dữ liệu từ UAV ra khỏi phần phục vụ người xem.

![Sơ đồ AWS của nhóm, từ CloudFront và S3 tới ALB, ECS, EMQX và các kho dữ liệu](images/aws_arch.png)

*Sơ đồ thiết kế trong Terraform. Bấm vào ảnh để phóng to. Lượt đo ở Sydney đi thẳng trong VPC, bỏ qua CloudFront và ALB. Nhóm đã dọn môi trường AWS sau khi đo.*

**Mở bản đồ.** Trình duyệt kết nối HTTPS tới CloudFront. Đây chính là CDN của dashboard. Các file HTML, CSS và JavaScript của React nằm trong một bucket S3 riêng. CloudFront đọc chúng qua Origin Access Control (OAC), nên tụi mình không phải mở bucket cho mọi người truy cập trực tiếp.

**Chọn một chiếc UAV.** Vẫn cùng tên miền đó, nhưng với `/api/*` và `/health*`, CloudFront tắt cache và chuyển request tới Application Load Balancer (ALB). ALB chia request cho các task FastAPI trên ECS Fargate. File JavaScript có thể dùng lại nhiều lần, còn vị trí của STRESS-001 cách đây một phút thì đâu còn là vị trí hiện tại nữa.

**Ở phía UAV**, simulator gửi MQTT thẳng tới EMQX trên EC2. Dữ liệu này không đi vòng qua CDN. Worker trên Fargate giữ kết nối với broker, cập nhật ElastiCache Redis và ghi lịch sử vào RDS PostgreSQL. Khi cần xuất nhật ký, API lưu bản trích xuất vào một bucket S3 khác qua VPC endpoint. Trong lần thử với STRESS-001, file đó có 8.447 điểm bay.

Tụi mình vẫn giữ một máy EC2 để chạy EMQX cùng simulator cho tiện thử nghiệm. Đổi lại, nếu tắt hẳn máy ấy thì cả nguồn phát lẫn broker đều dừng. Tăng số worker chẳng giúp được gì trong trường hợp đó. Đây cũng là giới hạn của bài test tắt một worker ở phần dưới.

Còn lúc triển khai, nhóm đẩy image lên ECR, dùng Systems Manager để chạy lệnh trên EC2 và xem log cùng biểu đồ CPU trong CloudWatch. Tách API và worker thành hai service trên ECS giúp tụi mình đặt chính sách tăng giảm số task riêng cho từng bên.

## Thế còn WAF, Lambda và Kafka?

Ba dịch vụ này **chưa có trong bản tụi mình chạy**. Nếu làm tiếp, mình sẽ cân nhắc từng cái theo ba tình huống dưới đây.

![Ba phương án mở rộng độc lập cho web, xử lý file và đọc lại sự kiện](images/extensions.svg)

**Khi mở dashboard ra Internet**, mình sẽ cân nhắc gắn [AWS WAF](https://docs.aws.amazon.com/waf/latest/developerguide/waf-chapter.html) vào CloudFront để giới hạn những đợt gọi API dồn dập. Hiện ALB đã giới hạn nguồn truy cập và kiểm tra header từ CloudFront. Một request đi đúng đường qua CloudFront vẫn có thể gọi API quá nhiều lần. Đó là chỗ WAF có ích.

**Khi cần báo cáo sau chuyến bay**, mình sẽ cho sự kiện tạo file trên S3 [gọi Lambda](https://docs.aws.amazon.com/lambda/latest/dg/with-s3.html) để tính quãng đường và mức pin tiêu hao. Người dùng có thể đóng tab ngay sau khi xuất log. Hàm chạy xong thì ghi kết quả sang một thư mục khác, tránh tự kích hoạt lại chính nó.

**Khi nhiều nhóm cần đọc lại dữ liệu**, ví dụ một nhóm phát hiện bất thường còn nhóm khác tính thống kê cho cả tuần, mình mới tính tới [Apache Kafka](https://kafka.apache.org/intro/). Một tiến trình có thể chuyển dữ liệu từ EMQX sang Kafka để từng nhóm đọc theo tiến độ riêng. Còn với nhu cầu tua lại một chuyến bay như trên hình, truy vấn những điểm đã lưu trong PostgreSQL là đủ.

## Mang lên AWS thì sao?

Ở Sydney, tụi mình chạy API và worker trên ECS Fargate. Mỗi task có 0,25 vCPU và 512 MiB RAM. EMQX và simulator chạy chung trên một máy EC2 t3.small. Phần lưu trữ chuyển sang RDS PostgreSQL, ElastiCache Redis và S3.

Đây là ba lượt cùng đặt simulator ở mức 50 UAV, mỗi chiếc gửi 10 lần/giây. Mỗi lượt đo kéo dài khoảng hai phút.

| Môi trường | Worker | Bản tin nhận/s | Dòng ghi/s | p95 ghi một lô |
| --- | ---: | ---: | ---: | ---: |
| K3s trên laptop | 5 | 484,51 | 484,06 | 9,60 ms |
| Fargate lúc đầu | 2 | 485,15 | 484,88 | 9,90 ms |
| Fargate sau khi scale | 4 | 486,71 | 486,37 | 13,91 ms |

*Cột cuối đo thời gian ghi database. Ví dụ, ở lượt Fargate đầu tiên, khoảng 95% số lô ghi xong trong 9,90 ms. Một điểm bay còn có thể phải chờ trong hàng đợi trước khi được ghi.*

Quay lại câu hỏi ban đầu. 50 chiếc, mỗi chiếc gửi 10 lần một giây, tính ra nguồn phát chỉ nhắm tới **500 bản tin/giây**. Với 2 worker, backend đã nhận được khoảng 485. Thêm worker mà vẫn giữ nguyên simulator thì lấy đâu ra gần 1.000 bản tin mỗi giây để xử lý?

Chỗ thấy rõ khác biệt là CPU. Khi có 2 task, CPU của worker ở khoảng 54%. Sau khi ECS lần lượt tăng lên 3 rồi 4 task theo ngưỡng mục tiêu 45%, con số này về khoảng 40%. Mỗi task còn dư thêm tài nguyên, trong khi p95 ghi lô ở lượt sau lại cao hơn.

Còn khoảng 13 bản tin mỗi giây chênh so với mức 500 thì sao? 500 là phép tính từ cấu hình. Muốn biết chính xác có bao nhiêu bản tin thất lạc, mình cần đếm từ phía phát và đối chiếu từng bản tin với phía nhận. Chỉ lấy 500 trừ 487 rồi báo mất 2,6% dữ liệu thì hơi oan cho cái broker.

## Thử tắt một worker giữa chừng

Lúc đang chạy 50 UAV trên AWS, tụi mình dừng một trong bốn worker. ECS mất **31,05 giây** để task thay thế chuyển sang RUNNING. Trong khoảng theo dõi đó, ba task còn lại vẫn nhận được 30.420 bản tin.

Trên K3s, pod thay thế mất **7,4 giây** để Ready. Nhưng có một chi tiết dễ bỏ qua nếu chỉ ngồi nhìn terminal chờ pod lên lại. Script kiểm tra Redis cứ 50 ms đọc một lần và có 8 lần không tìm thấy key đang theo dõi. Chừng đó chưa đủ để kết luận bản đồ đứng hình liên tục 400 ms. Nó cho mình một lý do để lần sau đo thêm ở ngay trình duyệt.

Hai mốc Ready và RUNNING cũng khác nhau. Cụm K3s chỉ có một node, còn phép đo AWS đi trong mạng riêng của VPC, không qua ALB hay CloudFront. Mình sẽ không dùng hai con số này để kết luận bên nào phục hồi nhanh hơn cho người đang xem bản đồ.

## Nếu làm tiếp

Mình muốn thêm một số thứ tự vào từng bản tin của mỗi UAV. Lúc ấy, nếu STRESS-001 nhảy từ điểm 102 sang 104, mình có thể lần ngược lại xem điểm 103 đã rời simulator chưa, worker nào nhận và database đã ghi xuống chưa.

Rồi mình sẽ mở lại màn hình replay, kéo đúng tới đoạn tắt worker. Cuối cùng, điều mình muốn biết nhất vẫn là **đường bay của chiếc UAV lúc đó có bị đứt một đoạn nào không**.

---

*Số liệu lấy từ các lượt thực nghiệm của nhóm ngày 17/12/2026. Ảnh giao diện và Grafana dùng để minh họa các chức năng của dự án, không dùng làm nguồn số liệu cho bảng.*
