# Thử cho 50 UAV bay cùng lúc trên K3s và AWS Fargate

[**Xem mã nguồn dự án trên GitHub**](https://github.com/lazy128/uav-cloud-monitoring) · [AWS v2 · CD lên ECS](https://lazy128.github.io/uav-cloud-notes/#aws-live) · [Lab vận hành · 6 ảnh kiểm thử](https://lazy128.github.io/uav-cloud-notes/#ops-lab) · [CD trên Kubernetes 3 node](https://lazy128.github.io/uav-cloud-notes/#cd-k8s) · [Triển khai AWS v1](https://lazy128.github.io/uav-cloud-notes/#aws-console) · [Kiến trúc AWS v2](https://lazy128.github.io/uav-cloud-notes/#aws-v2) · [10 ảnh Console v2](https://lazy128.github.io/uav-cloud-notes/#lab-v2) · [Đọc bài trên GitHub Pages](https://lazy128.github.io/uav-cloud-notes/)

[lazy128](https://github.com/lazy128) · 24/12/2026 · Cập nhật 02/01/2027 · Cloud Computing / MQTT / Kubernetes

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

## Bấm đồng bộ đội hình thì chuyện gì xảy ra?

![Bảng điều khiển bầy đàn với lựa chọn đội hình tròn, độ cao và nút đồng bộ](images/ui_swarm_control.png)

*Trong tab Bầy đàn, nhóm chọn CIRCLE và độ cao 60 m. Bên dưới bản đồ là trạng thái của từng chiếc.*

Tụi mình sắp ID theo thứ tự rồi chia đều một vòng tròn cho cả đàn. Với 50 chiếc, hai vị trí liên tiếp cách nhau **7,2 độ**. Chọn đội hình chữ V thì chiếc đầu đứng ở đỉnh, các chiếc còn lại được xếp xen kẽ sang hai cánh. Lúc gọi cả đàn về bằng `SWARM_RTH`, mỗi chiếc được giao một độ cao đích cách chiếc trước 10 m.

Cũng có thể chọn riêng một chiếc để giữ vị trí, quay về hoặc hạ cánh. Mình thích nhìn cột ACK khi demo vì nó cho biết lệnh đã đi tới đâu. `SENT` là đã gửi, `ACCEPTED` là phía mô phỏng đã nhận và chấp nhận lệnh, còn `COMPLETED` mới là thực hiện xong. Lệnh cũng có thể bị từ chối.

Lần thử trên AWS, API phản hồi lệnh `FORMATION_SYNC` cho 50 chiếc sau **73,44 ms**. Đó là lúc API trả lời người gửi. Cả đàn còn phải di chuyển về vị trí được giao.

### Hai chiếc bay gần nhau đến mức nào thì phải tránh?

Vòng xanh bán kính 1,2 km trên bản đồ dùng để kiểm tra vùng bay. Mỗi khi nhận tọa độ, backend tính khoảng cách tới tâm bằng công thức Haversine. Ra ngoài vòng thì chiếc đó bị gắn cờ `WARNING_OFF_TRACK`.

Còn chuyện hai chiếc suýt chạm nhau lại cần cả độ cao. Theo cấu hình mặc định, bộ điều phối quét mỗi nửa giây. Hai chiếc đang bay phải vừa cách nhau dưới 50 m theo phương ngang, vừa chênh dưới 15 m theo chiều cao thì mới nhận cặp lệnh tránh nhau. Một chiếc được yêu cầu lên 15 m, chiếc kia xuống 15 m trong 8 giây.

Phần dễ vướng ở đây là có tới 5 worker cùng nhìn thấy một cặp UAV. Nhóm dùng khóa Redis để chọn worker điều phối và đặt khoảng nghỉ 10 giây cho từng cặp, tránh gửi lệnh liên tục qua mỗi lần quét.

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

## Từ đường bay đến file nhật ký

![Danh sách nhật ký chuyến bay trong MinIO cùng các nút xem, tải JSON và CSV](images/ui_logs.png)

*Trong tab Nhật ký chuyến bay, mình có thể mở lại một file hoặc tải về dạng JSON hay CSV.*

Để vẽ đường bay, API cho phép chọn khoảng thời gian và giới hạn số điểm trả về. Khi lấy mẫu thưa hơn, hàm xử lý trong bộ nhớ giữ điểm đầu và điểm cuối nếu còn ít nhất hai vị trí để vẽ. Còn nút lưu nhật ký gọi `POST /api/logs/archive/{uav_id}` để lấy hành trình đầy đủ. File lưu cả ID, thời điểm xuất, nguồn dữ liệu, số điểm và danh sách tọa độ.

## Chạy thử trên laptop

Bản local dùng Docker Compose. Giao diện React và Leaflet được đóng gói cùng Nginx. Từ thư mục gốc của dự án, tụi mình chạy hai lệnh sau rồi mở dashboard ở `localhost:8501`.

```sh
cp .env.example .env
docker compose up -d --build
```

### Từ Compose sang K3s

Tụi mình dựng một cụm K3s một node bằng k3d trên Docker Desktop. Manifest của nhóm có hai pod EMQX, Redis, MinIO, TimescaleDB và simulator. Phần web có Nginx và Traefik. Riêng lượt đo tải chỉ chạy các thành phần xử lý dữ liệu, API và Prometheus, không bật frontend, Ingress hay Grafana. API và worker chạy thành hai Deployment riêng. Cả hai đều được phép tăng từ 2 lên tối đa 5 pod, với mục tiêu CPU bằng 60% mức request của mỗi pod.

Để chuyển sang tải cao và theo dõi HPA, mình dùng hai lệnh này trên cụm đã cài sẵn các service của đồ án.

```sh
kubectl -n uav-system set env deploy/uav-simulator \
  SIMULATOR_MODE=stress NUM_UAVS=50 PUBLISH_INTERVAL=0.1

kubectl -n uav-system get hpa -w
```

Sau khoảng **55 giây**, cả 5 pod worker đã Ready. Phía API vẫn chỉ có 2 pod. Cũng hợp lý, vì lúc này mình vừa tăng số UAV gửi dữ liệu chứ có mở thêm cái dashboard nào đâu.

![Prometheus hiển thị 2 API và 5 worker ở trạng thái UP](images/prometheus_targets.png)

*Trong trang Targets của Prometheus, nhóm backend-api có 2/2 và backend-worker có 5/5 endpoint trả lời. Đây là chỗ tụi mình kiểm tra trước khi đọc các biểu đồ.*

![Grafana hiển thị 5 worker, 2 API và đồ thị số bản tin MQTT mỗi giây](images/grafana_overview.png)

*Dashboard Grafana của dự án. Mình hay nhìn hai ô cạnh nhau ở hàng giữa để xem tốc độ nhận bản tin và thời gian ghi một lô xuống database.*

Hạ tải về 5 chiếc thì mất khoảng 109 giây để số worker trở về 2. Thành ra nếu vừa đổi cấu hình xong đã chạy lượt tiếp theo, rất có thể mình đang đo 5 chiếc UAV với cả 5 worker của lượt trước. Ở lần đo lại, tụi mình đợi số pod về 2 rồi chờ thêm 30 giây mới bắt đầu lấy mẫu.

### Năm worker có phải là năm máy ảo?

Trong bài lab IaaS này, Docker Desktop chạy một máy ảo Linux trên laptop với 20 CPU logic và khoảng 7,57 GiB RAM dùng chung. Bên trong đó, k3d dựng cụm uav-exp với đúng một node K3s. Khi HPA tăng số worker, cả 5 pod vẫn chia nhau tài nguyên trên cùng một máy.

Mình tham gia dựng và kiểm tra hạ tầng cùng nhóm, theo dõi CPU, RAM của pod và ghi lại các mốc tăng tải. Trong [log máy ảo Docker Desktop](https://github.com/lazy128/uav-cloud-monitoring/blob/main/experiments/evidence/docker-vm.log) lúc 23 giờ 29 ngày 17/12 theo giờ Việt Nam, mình tìm được các nhãn của cụm trong truy vấn Docker API.

```text
k3d.cluster=uav-exp
k3d.role=server
k3d.version=v5.9.0
k3d.cluster.network=k3d-uav-exp
```

Đây là lúc kiểm tra lại cụm sau khi đo. Để biết số worker thay đổi vào lúc nào, mình dùng [script theo dõi HPA](https://github.com/lazy128/uav-cloud-monitoring/blob/main/experiments/k3s_clean_check.py). Ở giây 1,2 có 2 worker sẵn sàng, giây 33,3 có 3 và giây 54,7 có đủ 5. API vẫn giữ 2 pod. Trong [một lần lấy mẫu khi tải cao](https://github.com/lazy128/uav-cloud-monitoring/blob/main/experiments/results/k3s-local/extended.json), mỗi worker dùng 137–155 millicore CPU và 65–66 MiB RAM.

Mình để [log và bảng số liệu hạ tầng](https://github.com/lazy128/uav-cloud-monitoring/blob/main/experiments/evidence/README.md) cạnh mã nguồn. Vì chỉ có một node, bài thử xóa pod ở cuối bài chỉ đo được khả năng khôi phục khi máy chủ vẫn hoạt động.

## V2 · CD trên Kubernetes và bài thử rút một worker

Mình chọn một trong hai worker node để bảo trì. Trước khi rút node này, mình kiểm tra cả hai dịch vụ đã có bản sao trên worker còn lại.

Ngày 28/12/2026, mình đẩy commit **855c97b** lên main. Sau khi năm job kiểm tra chạy xong, [GitHub Actions](https://github.com/lazy128/uav-cloud-monitoring/actions/runs/52147970610) tự dựng một cụm kind gồm một control plane và hai worker. Pipeline build image FastAPI và Nginx, gắn mã commit lên cả hai rồi nạp vào từng worker. Mình không cần bấm deploy.

![Sáu job của GitHub Actions trên main, gồm năm job kiểm tra và một job deploy](images/cd-workflow.png)

*Lượt chạy số 7 mất 3 phút 24 giây. Riêng bước triển khai và kiểm tra trên Kubernetes mất 2 phút 26 giây.*

Mình dùng [ba node Kubernetes v1.34.0](https://github.com/lazy128/uav-cloud-monitoring/blob/main/experiments/kind-cd/nodes.log) chạy trong Docker trên cùng một máy của GitHub. Mỗi worker ban đầu chạy một pod backend và một pod frontend. Ở lab này, mỗi backend vừa nhận MQTT vừa phục vụ API. Redis, Mosquitto và MinIO cùng nằm trong một pod trên worker thứ hai.

![Sơ đồ cụm Kubernetes 3 node trên kind gồm control-plane, worker, worker2, hai Deployment frontend và backend, pod dependencies, luồng drain và rollback](images/kind-k8s.png)

*Bấm vào ảnh để phóng to. Sơ đồ vẽ bằng Excalidraw theo cấu hình trong `infra/kind` và lượt chạy số 7. [Mở bản SVG](https://github.com/lazy128/uav-cloud-monitoring/blob/main/infra/kind/kind-k8s.svg) · [File Excalidraw](https://github.com/lazy128/uav-cloud-monitoring/blob/main/infra/kind/kind-k8s.excalidraw).*

### Thử chuyển hết ứng dụng sang worker thứ hai

Mình đặt PodDisruptionBudget riêng cho frontend và backend. Mỗi bên phải còn ít nhất một pod khả dụng khi Kubernetes xét yêu cầu di dời. Sau đó mình chạy kubectl drain trên worker thứ nhất và đợi các pod thay thế sẵn sàng.

| Mốc | Worker 1 | Worker 2 | Bản tin đọc lại qua HTTP 200 |
| --- | --- | --- | --- |
| Trước khi drain | 1 API · 1 web | 1 API · 1 web | [CD-f0e1aad7da](https://github.com/lazy128/uav-cloud-monitoring/blob/main/experiments/kind-cd/deploy.log) |
| Đã drain | Không nhận pod | 2 API · 2 web | [CD-28745d7232](https://github.com/lazy128/uav-cloud-monitoring/blob/main/experiments/kind-cd/drain.log) |
| Cân bằng lại | 1 API · 1 web | 1 API · 1 web | [CD-b88a066df4](https://github.com/lazy128/uav-cloud-monitoring/blob/main/experiments/kind-cd/drain.log) |

Điểm mình dễ nhầm nhất là lệnh uncordon. Lệnh này cho worker nhận pod mới nhưng bốn pod đang chạy vẫn ở nguyên trên worker thứ hai. Mình dùng Eviction API để di dời lần lượt một pod của mỗi dịch vụ, rồi kiểm tra lại tên node của cả bốn pod.

Mỗi lần kiểm tra, script gửi một mã UAV mới qua MQTT. Mình chỉ tính là đạt khi gọi /api/uavs qua Nginx và đọc lại đúng mã, đúng độ cao 55 m. [Log drain](https://github.com/lazy128/uav-cloud-monitoring/blob/main/experiments/kind-cd/drain.log) cho thấy việc đọc thành công sau khi chuyển pod và sau khi cân bằng lại. Mình không gửi yêu cầu liên tục trong lúc chuyển nên chưa thể kết luận có gián đoạn hay không.

### Đẩy thử một bản có readiness probe sai

Mình cố tình đổi đường dẫn kiểm tra của backend từ /health/ready thành /invalid-readiness-drill. Pod mới không qua được kiểm tra. Sau 25 giây, script triển khai gọi rollout undo. Kubernetes dùng lại cấu hình revision 1 và ghi nhận lần khôi phục là **revision 3**.

![Các bước thực thi job Deploy UAV to Kubernetes, gồm drain, rollback và xóa cụm](images/cd-steps.png)

*Bước kiểm tra rollback chỉ đạt khi image, đường dẫn readiness và số revision đều đúng, rồi ứng dụng xử lý được bản tin mới.*

Sau khi khôi phục, [log rollback](https://github.com/lazy128/uav-cloud-monitoring/blob/main/experiments/kind-cd/rollback.log) ghi nhận mã **CD-18a1886373** qua HTTP 200. Script cũng ghi và tìm lại được nhật ký trong MinIO. Lệnh điều khiển thiếu token trả HTTP 401 như dự kiến.

### Mở lại bản đồ trên cụm local

Mình dựng cùng cấu hình trên Docker Desktop và chạy thêm [pod giả lập](https://github.com/lazy128/uav-cloud-monitoring/blob/main/experiments/kind-cd/local-fleet.txt) cho năm UAV. Trong ảnh, UAV-04 đã bay ra ngoài bán kính 1,2 km. Bốn chiếc còn lại vẫn ở trong vùng xanh.

![Dashboard Kubernetes local với năm UAV, một cảnh báo UAV-04 lệch hành lang](images/cd-dashboard.png)

*Ảnh chụp qua cổng 18501 trên máy mình. Pipeline trên GitHub dùng từng bản tin thử riêng để kiểm tra đường đi của dữ liệu.*

Cả hai cụm đã được gỡ sau khi thử. Bài này kiểm tra bảo trì worker chạy ứng dụng. Mình chưa thử mất cả máy chủ hay mất worker chứa dữ liệu. [Cách dựng lại](https://github.com/lazy128/uav-cloud-monitoring/tree/main/infra/kind) · [Bốn file log từ GitHub Actions](https://github.com/lazy128/uav-cloud-monitoring/tree/main/experiments/kind-cd) · [Workflow](https://github.com/lazy128/uav-cloud-monitoring/blob/main/.github/workflows/checks.yml).

## Kiến trúc AWS v2 · Ai được phép gửi lệnh cho UAV?

Mình muốn chia sẻ đường dẫn bản đồ để người khác theo dõi UAV, nhưng chỉ người có mã điều khiển mới được phép gửi lệnh quay về.

Trong [thiết kế AWS](https://github.com/lazy128/uav-cloud-monitoring/tree/main/infra/v2), mình tách quyền xem bản đồ khỏi quyền gửi lệnh. Muốn hiểu tại sao cần làm cả ở AWS lẫn FastAPI, cứ lần theo một lần bấm nút trên hình này.

![Sơ đồ v2 với CloudFront, WAF, ALB, ba lớp subnet, ECS, EMQX, Redis, RDS và cảnh báo](images/aws-v2.png)

*Bấm vào ảnh để xem từng cổng. Mỗi khung subnet đại diện cho một cặp subnet ở hai AZ. Sơ đồ mô tả cấu hình Terraform v2. Phần lab ngày 27/12 ghi rõ những thành phần mình đã dựng trên AWS.*

### Cùng một bản đồ, hai loại yêu cầu

Theo thiết kế đầy đủ, CloudFront lấy giao diện từ bucket S3 riêng qua OAC. Còn khi bấm cho UAV-01 quay về, trình duyệt gửi `POST /api/uavs/UAV-01/command`. Đường dẫn này đi qua WAF và CloudFront, tới ALB bằng HTTPS rồi mới vào FastAPI.

ALB chỉ nhận kết nối từ dải IP dành cho CloudFront và kiểm tra thêm một header bí mật. Đến đây mình biết request đã đi qua đúng đường vào. Còn người bấm nút có quyền hay không thì [FastAPI kiểm tra riêng](https://github.com/lazy128/uav-cloud-monitoring/blob/main/apps/backend/app/main.py).

Ở bản v2, bạn vẫn xem được bản đồ khi chưa nhập mã. Mở mục **Quyền điều khiển** rồi nhập mã thì tab đó mới gửi kèm mã khi ra lệnh hoặc lưu nhật ký. Tải lại trang là mã mất. Mình giữ cách này cho dữ liệu mô phỏng với mã riêng theo vai trò. Mình chưa lưu lịch sử thao tác theo từng người.

Mình chỉ viết lại đường dẫn cho giao diện React. Nếu gọi API tìm một UAV không tồn tại, trình duyệt phải nhận mã lỗi từ API thay vì trang HTML với mã 200.

### Từ ALB có đi thẳng đến database được không?

Mình ghi từng kết nối trong [module mạng](https://github.com/lazy128/uav-cloud-monitoring/blob/main/infra/v2/modules/network/main.tf) rồi để Terraform tạo rule đi ra ở đầu gửi và rule đi vào ở đầu nhận. Lúc xem lại, mình chỉ cần đọc một bảng.

| Nơi gửi | Nơi nhận | Cổng TCP |
| --- | --- | ---: |
| CloudFront | ALB | 443 |
| ALB | FastAPI | 8000 |
| API và worker | EMQX | 1883 |
| API và worker | Redis | 6379 |
| API và worker | PostgreSQL | 5432 |

Vậy worker nhận bản tin bằng cách nào khi không mở cổng inbound? Worker chủ động kết nối đến EMQX, đăng ký topic rồi nhận bản tin trên chính kết nối đó. Các UAV gửi vị trí qua MQTT. WAF chỉ thấy các request web.

Mình chia VPC thành sáu subnet. ALB nằm ở lớp public. API, worker và máy EC2 chạy broker nằm ở lớp ứng dụng, không có IP public. Hai subnet dành cho Redis và PostgreSQL không có đường mặc định ra Internet. Ứng dụng đi S3 qua gateway endpoint, còn khi tải image thì đi qua NAT. Mình vẫn cho phép HTTPS đi ra ngoài từ lớp ứng dụng.

### Nếu giới hạn request thì bản đồ có ngừng cập nhật?

Mặc định dashboard hỏi vị trí mỗi 3 giây. Một tab mở liên tục trong 5 phút sẽ gửi khoảng 100 lượt hỏi vị trí. Nếu 30 tab dùng chung một IP, riêng việc cập nhật bản đồ đã chạm mốc 3.000 lượt, chưa tính xem lại hành trình.

Đó là lý do mình để [AWS WAF](https://github.com/lazy128/uav-cloud-monitoring/blob/main/infra/v2/modules/waf/main.tf) ở chế độ **Count** trước. Mình đặt ngưỡng theo IP cho `/api/*`, kèm ba nhóm rule của AWS. Trước khi bật chặn cần xem log để biết bao nhiêu yêu cầu hợp lệ sẽ bị ảnh hưởng. Phép tính 30 tab là ví dụ ước lượng.

### Làm sao biết một bản cập nhật bị lỗi?

Mình thêm [GitHub Actions](https://github.com/lazy128/uav-cloud-monitoring/actions/workflows/checks.yml) để chạy test, build image và kiểm tra Terraform. Workflow phát hành lên AWS ECS dùng OIDC để lấy quyền tạm thời. Có thể chạy thủ công hoặc bật UAV_AUTO_DEPLOY sau khi cấu hình và kiểm thử trên AWS. Ngày 02/01 mình đã chạy Release v2 trên ECS ở Sydney. Phần cuối bài có ảnh, log và liên kết tới GitHub Actions. Script cập nhật worker trước, rồi mới đến API. Nếu ECS tự quay về revision trước, dịch vụ vẫn có thể báo ổn định. Vì vậy script còn kiểm tra mã phiên bản đang chạy trước khi tải giao diện lên S3.

[Dashboard CloudWatch](https://github.com/lazy128/uav-cloud-monitoring/blob/main/infra/v2/observability.tf) gom tám cảnh báo. Chẳng hạn, nếu API bắt đầu trả nhiều lỗi 5xx, mình sẽ xem target nào không qua được health check, đối chiếu với lần phát hành gần nhất rồi xem log của task đó. SNS nhận thông báo khi cảnh báo bật và khi chỉ số trở lại bình thường.

### Phần nào đã kiểm tra?

Mình chạy 25 test backend, 9 test frontend, kiểm tra TypeScript và build giao diện. Terraform đã qua validate và hai bài test mô phỏng, một cho mạng, một cho toàn bộ cấu hình. [Hướng dẫn triển khai](https://github.com/lazy128/uav-cloud-monitoring/tree/main/infra/v2#readme) ghi các bước để kiểm tra tiếp trên AWS.

Khi chạy đầy đủ v2, mình muốn đo thêm hai điều. Một là độ trễ khi đi hết đường CloudFront → ALB → API. Hai là thời gian phục hồi nếu chính máy chạy EMQX gặp sự cố. Bản v2 có hai AZ nhưng vẫn dùng một broker, một NAT và mỗi kho dữ liệu chỉ có một máy.

*Sơ đồ dùng [bộ icon chính thức của AWS](https://aws.amazon.com/architecture/icons/). [Mở bản SVG](https://github.com/lazy128/uav-cloud-monitoring/blob/main/infra/v2/aws-v2.svg) để xem chi tiết.*

## Lab AWS v2 · Đi thẳng vào S3 có đọc được file không?

Ngày 27/12/2026, mình dựng riêng một phần hạ tầng v2 ở Sydney để thử. Mình đặt một file index.html vào bucket S3 riêng tư, cho CloudFront ký yêu cầu bằng Origin Access Control (OAC), rồi mở cùng file đó theo hai đường.

| Giờ UTC | Đường truy cập | HTTP | Kết quả |
| --- | --- | --- | --- |
| 13:13:23 | CloudFront · lần 1 | 200 | Đúng nội dung · Miss |
| 13:13:24 | CloudFront · lần 2 | 200 | Đúng nội dung · Hit |
| 13:13:24 | S3 · không ký | 403 | Từ chối truy cập |

Lượt đầu CloudFront lấy file từ S3. Một giây sau, mình nhận lại đúng nội dung từ cache. Khi bỏ qua CloudFront và gọi trực tiếp URL của file bằng một yêu cầu không ký, mình nhận 403. Đây là kết quả cho file thử này. Mình chưa đo độ trễ của API.

![Distribution CloudFront của lab ở trạng thái Enabled](images/v2-cloudfront.png)

*CloudFront chỉ dùng một origin S3 trong lần thử này. Bucket policy cấp quyền đọc cho đúng distribution.*

![Bốn rule WAF gồm ApiPerIp và ba nhóm rule AWS quản lý](images/v2-waf.png)

*Web ACL gắn với CloudFront. Cả bốn mục đều ở chế độ Count. Hai lượt tải file tĩnh không đi qua đường dẫn `/api/*` nên chưa thử được ngưỡng theo IP.*

### Từ ALB vào API, cổng nào mở?

Mình tạo ALB và target group để kiểm tra cách đặt subnet và gắn security group. Lần này mình chưa có tên miền và chứng chỉ ACM cho origin, nên dừng trước bước tạo listener HTTPS. API, worker, broker và các kho dữ liệu chưa chạy trong lab này.

![VPC Resource Map với sáu subnet trên ap-southeast-2a và ap-southeast-2b](images/v2-vpc1.png)

*Mỗi AZ có một subnet public, một subnet ứng dụng và một subnet dữ liệu. Console hiện bốn bảng định tuyến vì còn có bảng mặc định của VPC.*

![NAT gateway ở trạng thái Available](images/v2-nat.png)

*Hai subnet ứng dụng dùng chung một NAT gateway. Đường đến S3 có gateway endpoint riêng. Nếu AZ chứa NAT gặp sự cố, cả hai subnet ứng dụng có thể mất đường ra Internet.*

![Application Load Balancer ở trạng thái Active trên hai AZ](images/v2-alb.png)

*ALB đã Active ở hai AZ. Target group vẫn trống, nên trạng thái này chưa cho biết API có phục vụ được yêu cầu hay không.*

![Security group API chỉ có một rule inbound TCP 8000](images/v2-inbound.png)

*Inbound của API chỉ nhận TCP 8000 từ security group của ALB. Không có rule mở cổng 8000 cho mọi địa chỉ IP.*

![Bốn rule outbound của API cho Redis, HTTPS, MQTT và PostgreSQL](images/v2-outbound.png)

*Outbound của API cho phép đến Redis qua 6379, EMQX qua 1883 và PostgreSQL qua 5432 theo từng security group đích. Riêng HTTPS 443 vẫn cho phép đến mọi địa chỉ IPv4.*

### Nếu chưa chạy ứng dụng thì CloudWatch hiện gì?

![Tám cảnh báo CloudWatch ở trạng thái Insufficient data](images/v2-alarms.png)

*Lúc chụp, cả tám alarm đều hiện Insufficient data. Mình đã tạo dashboard và đặt ngưỡng, nhưng chưa có tải để kiểm tra lúc alarm bật và lúc phục hồi.*

![Topic SNS tiêu chuẩn của lab](images/v2-sns.png)

*Các alarm trỏ đến topic SNS này. Mình chưa đăng ký email nhận cảnh báo nên chưa kiểm tra được khâu gửi đến hộp thư.*

![Năm mục trong Secrets Manager, chỉ có metadata](images/v2-secrets.png)

*Mình chỉ tạo tên cho năm mục trong Secrets Manager. Không có mật khẩu hoặc token thật trong lab.*

### Dọn lab sau khi chụp

Terraform mất 1 phút 26 giây để tạo NAT gateway, 2 phút 53 giây cho CloudFront và 2 phút 55 giây cho ALB. Các bước có chạy song song. Mình dùng các mốc này để ước lượng thời gian dựng lab.

Terraform đã tạo rồi gỡ đủ 72 tài nguyên, tính cả từng rule và liên kết. Mình kiểm tra lại state và đối chiếu 14 nhóm tài nguyên qua AWS CLI sau khi gỡ. Mười ảnh trên đã được cắt và che mã định danh.

[Cấu hình Terraform của lab](https://github.com/lazy128/uav-cloud-monitoring/tree/main/experiments/aws-v2) · [Ba phản hồi HTTP (JSON)](https://github.com/lazy128/uav-cloud-monitoring/blob/main/experiments/aws-v2/probe.json)

## V1 · Triển khai trên AWS và kiểm tra từng dịch vụ

Sáu ảnh dưới đây là ảnh nhóm chụp tại Sydney trong đợt triển khai ngày 17/12/2026. Mình trích phần liên quan của từng màn hình và bỏ các mã định danh. Các ảnh được chụp ở nhiều thời điểm, còn số liệu trong bảng lấy từ các lượt đo riêng.

Trong đợt đo ở Sydney, nhóm gọi API qua mạng riêng trong VPC, không đi qua CloudFront hay ALB. Simulator và EMQX chạy cùng trên EC2. Khi thử dừng một worker trên Fargate, nhóm vẫn giữ máy EC2 này hoạt động.

Terraform khai báo hai kho image trên ECR cho backend và simulator, cùng các nhóm log trong CloudWatch. Trong đợt đo, nhóm dùng Systems Manager để chạy lệnh trên EC2 và theo dõi CPU qua CloudWatch. Tách API và worker thành hai service trên ECS giúp tụi mình đặt chính sách tăng giảm số task riêng cho từng bên.

### ECS và EC2

![Hai service API và worker trên ECS đều Active, mỗi service có hai task đang chạy](images/aws_ecs_services.png)

*Nhìn cột Deployments and tasks ở bên phải. Cả API lẫn worker đều đang ở mức 2/2. Đây là cấu hình trước khi worker tăng lên 4 task.*

Mỗi task Fargate được cấp 0,25 vCPU và 512 MiB RAM. Còn máy chạy EMQX và simulator là một EC2 loại `t3.small`. Lúc kiểm tra, máy ở trạng thái Running và qua cả ba bước kiểm tra của EC2.

![EC2 t3.small đang chạy và đạt 3 trên 3 kiểm tra trạng thái](images/aws_ec2_emqx.png)

Bên AWS, máy ảo mình theo dõi là EC2 chạy EMQX và simulator. [Log Terraform lần đầu](https://github.com/lazy128/uav-cloud-monitoring/blob/main/experiments/evidence/aws-private-apply.log) ghi 19 giây để tạo máy. [Lần thứ hai](https://github.com/lazy128/uav-cloud-monitoring/blob/main/experiments/evidence/aws-private-v2-apply.log) mất 16 giây. Mốc này chỉ tính tới lúc Terraform báo tạo xong EC2. Script còn đợi Systems Manager kết nối được và ECS ổn định mới bắt đầu đo.

Trong [cấu hình riêng cho đợt đo](https://github.com/lazy128/uav-cloud-monitoring/blob/main/experiments/aws-lab/private-benchmark.patch), nhóm bỏ liên kết từ API tới ALB và cho máy EC2 gọi cổng 8000 của API và worker qua mạng riêng. Khi kết thúc, [log dọn tài nguyên](https://github.com/lazy128/uav-cloud-monitoring/blob/main/experiments/evidence/aws-destroy-v2-apply.log) ghi nhận 42 tài nguyên được hủy, tính cả hai kho image ECR.

### Redis, PostgreSQL và S3

Trên màn hình giám sát, bấm vào STRESS-001 là mình cần vị trí mới nhất. Bên AWS, dữ liệu đó nằm ở ElastiCache Redis 7.1.0. Tụi mình dùng loại `cache.t4g.micro`.

![ElastiCache Redis OSS 7.1.0 ở trạng thái Available](images/aws_elasticache.png)

Cũng chiếc đó, nhưng khi kéo thanh thời gian về đầu chuyến bay, API đọc lịch sử từ PostgreSQL. Trên máy cá nhân, nhóm dùng TimescaleDB. Trên AWS, database chạy RDS PostgreSQL 16.13, loại `db.t4g.micro`.

![RDS PostgreSQL trên db.t4g.micro ở trạng thái Available](images/aws_rds.png)

Còn lúc bấm lưu nhật ký, backend lấy toàn bộ hành trình để tạo file JSON. Trong lượt thử trên AWS, xuất **8.447 điểm** của STRESS-001 lên S3 mất **413,2 ms**. Nhóm kiểm tra lại object và ghi nhận S3 đã mã hóa phía máy chủ bằng AES256.

![S3 Console hiển thị một bucket lưu nhật ký](images/s3_header.png)

![Vùng Sydney và ngày tạo của bucket trên S3](images/aws_s3.png)

*Hai phần của cùng màn hình S3. Bucket lưu nhật ký nằm ở Sydney, vùng ap-southeast-2.*

### CloudWatch ghi lại lúc tăng worker

![CloudWatch CPUUtilization với đường xanh của worker và đường cam của API](images/aws_cloudwatch_ecs.png)

*Đường xanh là CPU của worker, đường cam là API. Mỗi điểm trên biểu đồ là giá trị trung bình trong một phút.*

Khoảng 22 giờ 35, tụi mình bật tải cao. Đường xanh lên gần 54% rồi nằm ngang suốt mấy phút. Đối chiếu với lịch sử Auto Scaling, ECS tăng lên 3 worker vào khoảng 22 giờ 42 và lên 4 vào khoảng 22 giờ 44. Lúc đó đường xanh đã hạ về quanh 40%. API vẫn giữ 2 task.

## Tăng gấp đôi worker thì được gì?

Đây là ba lượt cùng đặt simulator ở mức 50 UAV, mỗi chiếc gửi 10 lần/giây. Mỗi lượt đo kéo dài khoảng hai phút.

| Môi trường | Worker | Bản tin nhận/s | Dòng ghi/s | p95 ghi một lô |
| --- | ---: | ---: | ---: | ---: |
| K3s trên laptop | 5 | 484,51 | 484,06 | 9,60 ms |
| Fargate lúc đầu | 2 | 485,15 | 484,88 | 9,90 ms |
| Fargate sau khi scale | 4 | 486,71 | 486,37 | 13,91 ms |

*Cột cuối đo thời gian ghi database. Ví dụ, ở lượt Fargate đầu tiên, khoảng 95% số lô ghi xong trong 9,90 ms. Một điểm bay còn có thể phải chờ trong hàng đợi trước khi được ghi.*

Quay lại câu hỏi ban đầu. 50 chiếc, mỗi chiếc gửi 10 lần một giây, tính ra nguồn phát chỉ nhắm tới **500 bản tin/giây**. Với 2 worker, backend đã nhận được khoảng 485. Thêm worker mà vẫn giữ nguyên simulator thì lấy đâu ra gần 1.000 bản tin mỗi giây để xử lý?

Với ngưỡng CPU mục tiêu 45%, ECS đã chia tải cho nhiều task hơn. Nhưng nhìn sang cột cuối thì p95 ghi lô lại tăng từ 9,90 lên 13,91 ms. Thêm worker trong lượt này không làm cho từng lô ghi nhanh hơn.

Còn chênh lệch giữa 500 và 487 thì sao? 500 là mức tính từ cấu hình simulator, 487 là số đo ở worker. Lấy hai số đó trừ nhau rồi báo mất 2,6% dữ liệu thì hơi oan cho cái broker.

## Thử tắt một worker giữa chừng

Lúc đang chạy 50 UAV trên AWS, tụi mình dừng một trong bốn worker. ECS mất **31,05 giây** để task thay thế chuyển sang RUNNING. Trong khoảng theo dõi đó, ba task còn lại vẫn nhận được 30.420 bản tin.

Trên K3s, pod thay thế mất **7,4 giây** để Ready. Nhưng có một chi tiết dễ bỏ qua nếu chỉ ngồi nhìn terminal chờ pod lên lại. Script kiểm tra Redis cứ 50 ms đọc một lần và có 8 lần không tìm thấy key đang theo dõi. Chừng đó chưa đủ để kết luận bản đồ đứng hình liên tục 400 ms.

Hai mốc Ready và RUNNING cũng khác nhau. Cụm K3s chỉ có một node, còn phép đo AWS đi trong mạng riêng của VPC, không qua ALB hay CloudFront. Mình sẽ không dùng hai con số này để kết luận bên nào phục hồi nhanh hơn cho người đang xem bản đồ.

Lúc thử xóa một pod EMQX trên K3s, pod mới mất **23,77 giây** để Ready. Nhóm còn kiểm tra lại danh sách thành viên của cụm broker. Cả hai đã vào lại cụm.

## Những gì tụi mình kiểm tra ngoài bản đồ

Trong phép đo API, nhóm gọi bốn endpoint nội bộ, mỗi endpoint 200 lần ở từng mức tải. Tổng cộng là **1.600 request trên K3s và 1.600 trên AWS**, cả hai lượt đều không ghi nhận lỗi HTTP. Trên AWS, máy EC2 gọi thẳng một task API. Vì vậy các con số này chỉ mô tả đoạn bên trong VPC.

Trong mã nguồn còn có 21 bài test cho backend và simulator. Có cả những tình huống nhìn bản đồ khó nhận ra, như khi ACK cũ về sau ACK mới, hàng đợi ghi database bị đầy hay hai worker cùng giành quyền gửi lệnh tránh va chạm. Lần chạy lại trên máy bằng pytest, cả 21 bài đều đạt. Những bài có dùng dịch vụ giả lập chỉ kiểm tra logic của ứng dụng.

Quay lại hai con số 485 và 487. Thứ mình thấy rõ nhất sau khi ghép biểu đồ CloudWatch với bảng đo là cùng một lượng dữ liệu đã được chia cho nhiều worker hơn. Đến lúc tụi mình dừng một task, ba task còn lại vẫn nhận bản tin. Còn việc có đủ từng điểm bay từ lúc phát đến lúc lưu hay không thì riêng các bộ đếm này chưa trả lời được.

---

*Nhóm đo trên K3s và AWS ngày 17/12/2026. Sau khi dọn môi trường, lúc 00 giờ 17 ngày 18/12, nhóm kiểm tra lại Terraform và các nhóm tài nguyên AWS trong đợt thử. Không còn tài nguyên thử nghiệm nào trong danh sách kiểm tra. Ảnh dashboard, Prometheus và Grafana minh họa các lần chạy riêng.*

## V2 · Kiểm thử vận hành UAV

Ngày 01/01/2027, mình thử lại một tình huống trên cùng dự án Cloud Computing. Nếu bản đồ vẫn trả HTTP 200 nhưng vị trí UAV đã cũ, làm sao phát hiện? Mình đo cả thời gian phản hồi lẫn tuổi dữ liệu, sau đó thử đường gửi cảnh báo, khôi phục dữ liệu và quay lại phiên bản cũ.

Các phép đo dưới đây chạy trên Docker và kind ở máy cá nhân. Mình chụp trực tiếp Alertmanager và truy vấn Loki khi lab hoạt động. Các ảnh terminal còn lại hiển thị lệnh đọc lại log đã lưu và kết quả chạy lại test phát hành. [Cách chạy từng bài](https://github.com/lazy128/uav-cloud-monitoring/blob/b61e19cda76643eb109c9c0080be58fadec4dea2/ops/README.md) · [Toàn bộ kết quả](https://github.com/lazy128/uav-cloud-monitoring/blob/b61e19cda76643eb109c9c0080be58fadec4dea2/ops/evidence/README.md)

### 01 · API trả lời nhanh, dữ liệu có còn mới?

Trong 60 giây, k6 bắt đầu 5 vòng mỗi giây. Mỗi vòng đọc danh sách UAV và lịch sử của UAV-01. Mình kiểm tra có ít nhất 5 UAV và thời gian của từng mẫu lệch dưới 10 giây so với đồng hồ máy đo.

**602 yêu cầu HTTP, 0 lỗi, p95 đạt 33,74 ms.** Cả 301 lần đọc danh sách đều đạt điều kiện về độ mới. P95 ở đây đo thời gian đọc HTTP. Phép đo ghi theo lô ở phần trên đo công đoạn khác. Một phút đủ để kiểm tra nhanh sau khi sửa code, còn mục tiêu 99% lượt đọc có dữ liệu mới trong 30 ngày cần theo dõi dài hơn.

![k6 ghi nhận 602 yêu cầu và không bỏ vòng kiểm thử nào](images/ops-k6.png)

Đối chiếu với [log k6](https://github.com/lazy128/uav-cloud-monitoring/blob/b61e19cda76643eb109c9c0080be58fadec4dea2/ops/evidence/k6.txt) và [kết quả kiểm tra API](https://github.com/lazy128/uav-cloud-monitoring/blob/b61e19cda76643eb109c9c0080be58fadec4dea2/ops/evidence/smoke.txt).

### 02 · Theo dõi từ lúc phát cảnh báo đến khi hết lỗi

Mình chủ động bật tín hiệu thử UavDeliveryDrill để Prometheus gửi cảnh báo sang Alertmanager. Trên giao diện, mình kiểm tra đúng tên cảnh báo và đúng nơi nhận local-inbox. Khi tắt tín hiệu, webhook phải nhận thêm trạng thái resolved. Bài này kiểm tra đường gửi nội bộ. Việc gửi qua SNS trên AWS vẫn cần kiểm chứng riêng.

![Alertmanager đang chuyển một cảnh báo UavDeliveryDrill đến local-inbox](images/ops-alertmanager.png)

Đối chiếu với [nhật ký webhook của lần đo ban đầu](https://github.com/lazy128/uav-cloud-monitoring/blob/b61e19cda76643eb109c9c0080be58fadec4dea2/ops/evidence/alerts.json).

Mình chuyển log từ ba dịch vụ Compose sang Loki. Mã 204 cho biết Loki đã nhận dữ liệu. Truy vấn lại nhãn service trả về backend, frontend và simulator. Khi bản đồ đứng hình, mình có thể lọc theo từng dịch vụ để xem simulator còn phát dữ liệu hay API đang lỗi. Hai dòng firing và resolved ở cuối ảnh lấy từ webhook của lần chạy lại.

![Loki trả về ba dịch vụ và webhook ghi nhận lúc bật, tắt cảnh báo](images/ops-loki.png)

Đối chiếu với [kết quả truy vấn Loki](https://github.com/lazy128/uav-cloud-monitoring/blob/b61e19cda76643eb109c9c0080be58fadec4dea2/ops/evidence/loki.json).

### 03 · Mất broker hoặc database thì còn ghi được không?

Mình tạo bản sao bằng pg_dump ở định dạng custom, kiểm tra SHA-256 rồi phục hồi vào một container TimescaleDB riêng. Truy vấn sau phục hồi trả về **27.564 dòng của 5 UAV**. Database gốc vẫn nhận dữ liệu trong lúc thử nên số dòng ở đó có thể lớn hơn.

Trong một lab riêng, mình dừng PostgreSQL primary sau khi ghi bản ghi 42, đưa standby lên làm primary rồi ghi được bản ghi 43. Với hai node EMQX, mình kiểm tra QoS 1 qua hai broker, dừng broker thứ nhất rồi mở kết nối mới qua cùng địa chỉ HAProxy. Kết nối mới vẫn nhận được tin. Mình chưa đo mất dữ liệu hay khả năng tự nối lại của phiên MQTT cũ. Bước chuyển primary thực hiện thủ công.

![PostgreSQL nhận lệnh ghi sau khi chuyển primary và EMQX nhận tin sau khi dừng broker đầu tiên](images/ops-ha.png)

Đối chiếu với [log chuyển đổi](https://github.com/lazy128/uav-cloud-monitoring/blob/b61e19cda76643eb109c9c0080be58fadec4dea2/ops/evidence/ha.txt) và [log khôi phục](https://github.com/lazy128/uav-cloud-monitoring/blob/b61e19cda76643eb109c9c0080be58fadec4dea2/ops/evidence/restore.txt).

### 04 · Rollback xong, dữ liệu có đi hết luồng?

Trên cụm kind gồm một control plane và hai worker, mình giảm số replica của mỗi Deployment từ 2 xuống 1 rồi dùng Helm rollback về revision 1. Trong lịch sử, **revision 3** là lần áp dụng lại cấu hình cũ.

Trước và sau rollback, mình phát bản tin MQTT có mã riêng, đọc lại qua Redis → FastAPI → Nginx, ghi và liệt kê flight log ở MinIO, rồi kiểm tra lệnh thiếu token trả HTTP 401. Client MQTT ngắn hạn có in cảnh báo MQTT_CS_DISCONNECTED. Mình đối chiếu hai mã bản tin qua API để xác nhận dữ liệu đã đến.

![Ba node Ready, lịch sử Helm và kết quả kiểm tra sau rollback](images/ops-helm.png)

Đối chiếu với [log đầy đủ trước và sau rollback](https://github.com/lazy128/uav-cloud-monitoring/blob/b61e19cda76643eb109c9c0080be58fadec4dea2/ops/evidence/helm.txt).

### 05 · Phân quyền và phát hành

Khi bật REQUIRE_OPERATOR, pilot được gửi lệnh bay, archivist được lưu nhật ký và operator có cả hai quyền. Thiếu token hợp lệ trả 401, dùng token đúng nhưng sai quyền trả 403. Dữ liệu mô phỏng vẫn cho phép đọc công khai. Token dùng theo vai trò nên chưa thể thu hồi quyền riêng từng người.

[GitHub Actions trên b61e19c](https://github.com/lazy128/uav-cloud-monitoring/actions/runs/53166290230) có 6 job thành công, gồm triển khai và kiểm tra trên kind. Job release lên ECS được bỏ qua. Ở máy cá nhân, 30 test Python đạt với 1 cảnh báo, 3 test phát hành dùng dịch vụ giả lập và 3 test Terraform dùng mock provider đều đạt.

![Kết quả pytest, kiểm thử logic phát hành và Terraform mock](images/ops-checks.png)

Đối chiếu với [log kiểm thử](https://github.com/lazy128/uav-cloud-monitoring/blob/b61e19cda76643eb109c9c0080be58fadec4dea2/ops/evidence/checks.txt).

**Kế hoạch lúc kết thúc lab local ngày 01/01** gồm dựng và kiểm tra toàn tuyến v2, sau đó chạy phát hành GitHub Actions → ECS bằng OIDC. Khi kiểm tra mình cần đối chiếu revision thực tế của từng dịch vụ với bản vừa phát hành. Một dịch vụ đã tự rollback vẫn có thể báo ổn định.

Với giả định chạy 730 giờ ở Sydney, [mô hình chi phí](https://github.com/lazy128/uav-cloud-monitoring/blob/b61e19cda76643eb109c9c0080be58fadec4dea2/ops/cost.py) cho [tổng một phần](https://github.com/lazy128/uav-cloud-monitoring/blob/b61e19cda76643eb109c9c0080be58fadec4dea2/ops/evidence/cost.txt) là 173,43 USD với RDS Single-AZ và 195,17 USD với RDS Multi-AZ. Ước tính còn thiếu lưu lượng, ALB LCU, EBS, CloudFront, WAF, log và một số dịch vụ khác.

## AWS v2 · Từ 503 đến lần phát hành ECS

Ngày 02/01/2027, mình chạy lại UAV Monitoring ở Sydney với 5 UAV mô phỏng. Mình muốn kiểm tra hai việc. Dữ liệu trên bản đồ có thực sự đến từ luồng MQTT trên AWS? Khi đổi phiên bản ứng dụng, cả API và worker có chạy đúng bản vừa phát hành?

### 01 · Trang web mở được nhưng chưa có dữ liệu

Lúc 04:30 UTC, CloudFront trả 200 cho trang chủ và 503 cho /health/ready. Mình kiểm tra ECS và thấy cụm chưa có service hay task. RDS vẫn đang khởi tạo. Giao diện và API dùng hai nguồn khác nhau nên việc tải được HTML chỉ xác nhận nhánh S3.

Sau khi ECS chạy, có lúc API đã báo ready nhưng mqtt_publisher vẫn false và danh sách UAV trống. Vì vậy mình kiểm tra thêm kết nối MQTT, đọc danh sách hai lần cách nhau 4 giây rồi so timestamp của từng UAV. Sau khi EMQX và simulator chạy, cả 5 UAV đều có dữ liệu mới. Truy vấn lịch sử trả về 5 điểm, đọc danh sách nhật ký thành công và lệnh thiếu token trả 401.

![Lúc khởi tạo có 0 task và HTTP 503. Lần kiểm tra sau đọc được 5 UAV.](images/live-startup.png)

Lúc khởi tạo có 0 task và HTTP 503. Lần kiểm tra sau đọc được 5 UAV. [aws-startup.txt](https://github.com/lazy128/uav-cloud-monitoring/blob/main/ops/evidence/aws-startup.txt) · [aws-verify.txt](https://github.com/lazy128/uav-cloud-monitoring/blob/main/ops/evidence/aws-verify.txt)

![Dashboard qua CloudFront. Bốn UAV trong vùng an toàn và UAV-04 vượt hành lang khi chụp.](images/live-dashboard.png)

Dashboard qua CloudFront. Bốn UAV trong vùng an toàn và UAV-04 vượt hành lang khi chụp.

### 02 · CloudFront chuyển tiếp API tới đâu?

Tài khoản lab chưa có hosted zone công khai. Mình dùng địa chỉ HTTPS mặc định của CloudFront. Giao diện nằm trong bucket S3 riêng tư, CloudFront đọc bằng OAC. Truy cập trực tiếp index.html không ký trả 403. Với /api/* và /health*, CloudFront đi qua [VPC origin](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-vpc-origins.html) tới ALB nội bộ. Đoạn này dùng HTTP cổng 80 trong VPC. Sơ đồ Route 53 và ACM ở phần trên mô tả phương án tên miền riêng.

Simulator và EMQX chạy trên EC2 riêng tư. Worker nhận dữ liệu qua MQTT, cập nhật Redis và ghi lịch sử vào PostgreSQL 16.16 trên RDS. API chạy trong service Fargate riêng. ALB trải trên hai AZ nhưng mỗi service chỉ có một task khi đo. WAF có 4 quy tắc ở chế độ Count. Mình kiểm tra 8 alarm CloudWatch, chưa kiểm chứng việc giao email SNS trong lần này.

![Kết quả truy vấn AWS CLI trước phát hành. API và worker đều ổn định ở revision 1.](images/live-infra.png)

Kết quả truy vấn AWS CLI trước phát hành. API và worker đều ổn định ở revision 1. [aws-before.txt](https://github.com/lazy128/uav-cloud-monitoring/blob/main/ops/evidence/aws-before.txt) · [aws-baseline.txt](https://github.com/lazy128/uav-cloud-monitoring/blob/main/ops/evidence/aws-baseline.txt)

### 03 · GitHub đã build xong, vì sao AWS vẫn từ chối?

Workflow Release v2 đầu tiên lỗi ngay khi khởi tạo. Mình đổi bước xác minh để chỉ cho qua khi [Check v2 trên đúng commit](https://github.com/lazy128/uav-cloud-monitoring/actions/runs/53249239967) thành công, bao gồm bài triển khai kind 3 node. Lần kế tiếp qua bước đó nhưng AWS từ chối AssumeRoleWithWebIdentity.

Mình mở [sự kiện CloudTrail](https://github.com/lazy128/uav-cloud-monitoring/blob/main/ops/evidence/aws-denied.txt) và so trường sub với điều kiện trong IAM. GitHub gửi cả ID chủ sở hữu lẫn ID repo theo [định dạng định danh bất biến](https://docs.github.com/en/actions/reference/security/oidc). Điều kiện cũ chỉ có tên. Mình sửa Terraform để khớp đầy đủ hai ID và nhánh main, giữ nguyên audience sts.amazonaws.com rồi chạy lại riêng job lỗi.

Mình kích hoạt [Release v2](https://github.com/lazy128/uav-cloud-monitoring/actions/runs/53249254147) thủ công. GitHub Actions nhận quyền tạm thời qua OIDC, đẩy image lên ECR, cập nhật worker rồi mới cập nhật API. Giao diện được đồng bộ lên S3 sau khi API qua kiểm tra. Cuối cùng workflow yêu cầu CloudFront làm mới cache và kiểm tra lại. Mình giữ chế độ tự phát hành sau mỗi push ở trạng thái tắt.

![Lần chạy lại đã qua bước xác thực AWS và kiểm thử trước, trong và sau phát hành.](images/live-actions.png)

Lần chạy lại đã qua bước xác thực AWS và kiểm thử trước, trong và sau phát hành. [aws-actions.txt](https://github.com/lazy128/uav-cloud-monitoring/blob/main/ops/evidence/aws-actions.txt) · [aws-release.txt](https://github.com/lazy128/uav-cloud-monitoring/blob/main/ops/evidence/aws-release.txt)

### 04 · Làm sao biết ECS chạy đúng bản?

Lúc 04:46 UTC, API còn ở revision 1, worker đã chuyển sang revision 2 và đang triển khai. Đến 04:51 UTC, cả hai đều ở revision 2, trạng thái COMPLETED, đủ 1/1 task, image tag trùng SHA 61aeaca của lần phát hành. Kiểm tra thêm revision giúp phát hiện trường hợp ECS tự quay về bản cũ nhưng vẫn báo ổn định.

![Đối chiếu revision và image tag của từng service với GitHub Actions.](images/live-rollout.png)

Đối chiếu revision và image tag của từng service với GitHub Actions. [aws-transition.txt](https://github.com/lazy128/uav-cloud-monitoring/blob/main/ops/evidence/aws-transition.txt) · [aws-after.txt](https://github.com/lazy128/uav-cloud-monitoring/blob/main/ops/evidence/aws-after.txt) · [aws-final.txt](https://github.com/lazy128/uav-cloud-monitoring/blob/main/ops/evidence/aws-final.txt)

Đường đỏ dưới đây ghi nhận lỗi 5xx do ALB trả về lúc khởi tạo. Đường xanh lá là số target healthy tối thiểu theo phút, đọc theo trục trái. Đường xanh dương là số yêu cầu mỗi phút trên trục phải. Đây là kiểm tra chức năng ở mức tải thấp. Mình chưa đo tính liên tục của từng bản tin trong suốt đợt cập nhật.

![Biểu đồ xuất trực tiếp từ CloudWatch tại Sydney theo giờ UTC. Các ảnh terminal trong bài chụp lại trích đoạn log đã lưu, có liên kết để đối chiếu.](images/live-cloudwatch.png)

Biểu đồ xuất trực tiếp từ CloudWatch tại Sydney theo giờ UTC. Các ảnh terminal trong bài chụp lại trích đoạn log đã lưu, có liên kết để đối chiếu.

### 05 · Hai lỗi khi dựng lab và cách dọn

Gói Free Tier từ chối cấu hình RDS giữ backup 7 ngày. Mình dùng 1 ngày cho lab. Khi phiên AWS hết hạn giữa lần apply đầu tiên, Terraform để lại trạng thái mới hơn trên máy. Mình kiểm tra tiến trình đã dừng, đối chiếu mã định danh và số phiên bản của state, kiểm tra đúng khóa rồi khôi phục state lên S3. CloudFront VPC origin đã ở trạng thái Deployed nên mình giữ lại. Kế hoạch tiếp theo chỉ thêm 30 mục còn thiếu.

Sau khi lưu bằng chứng, mình đã gỡ 5 biến GitHub và nhà cung cấp OIDC tạo riêng cho lab. Terraform báo đã xóa 132 mục trong state, gồm cả các mục tạo chuỗi ngẫu nhiên. Mình dọn các phiên bản tệp S3, image ECR, revision ECS do workflow tạo và bucket lưu state. Lúc 05:05 UTC, AWS CLI không còn thấy tài nguyên hoạt động của lab trong các nhóm dưới đây. Bảy secret đang chờ xóa theo thời hạn khôi phục 7 ngày. Một số dịch vụ đã chạy qua đêm nên cần xem lại hóa đơn sau khi AWS cập nhật chi phí.

![Đối chiếu kết quả Terraform với AWS CLI sau khi dọn lab.](images/live-cleanup.png)

[Log dọn lab](evidence/aws-cleanup.txt)
