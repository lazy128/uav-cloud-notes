# UAV Monitoring v2 · Kubernetes và AWS

[Đọc trên GitHub Pages](https://lazy128.github.io/uav-cloud-notes/) · [Mã nguồn](https://github.com/lazy128/uav-cloud-monitoring) · [CD trên Kubernetes](https://lazy128.github.io/uav-cloud-notes/#cd-k8s) · [Kiến trúc AWS](https://lazy128.github.io/uav-cloud-notes/#aws-v2) · [10 ảnh Console](https://lazy128.github.io/uav-cloud-notes/#lab-v2)

[lazy128](https://github.com/lazy128) · 28/12/2026 · Cloud & DevOps

Mình dùng UAV mô phỏng để kiểm tra hai việc. Khi bảo trì một node Kubernetes, bản đồ còn nhận được vị trí mới không? Trên AWS, người xem bản đồ có thể truy cập thẳng vào S3 hoặc gửi lệnh điều khiển không?

Mình chạy ứng dụng trên cụm kind và dựng riêng một lab AWS ở Sydney. Phần Kubernetes có log triển khai và rollback. Phần AWS có sơ đồ thiết kế, kết quả thử CloudFront với S3 và 10 ảnh Console.

## CD trên Kubernetes · Rút một worker thì bốn pod đi đâu?

Mình chọn một trong hai worker node để bảo trì. Trước khi rút node này, mình kiểm tra cả hai dịch vụ đã có bản sao trên worker còn lại.

Ngày 28/12/2026, mình đẩy commit **855c97b** lên main. Sau khi năm job kiểm tra chạy xong, [GitHub Actions](https://github.com/lazy128/uav-cloud-monitoring/actions/runs/52147970610) tự dựng một cụm kind gồm một control plane và hai worker. Pipeline build image FastAPI và Nginx, gắn mã commit lên cả hai rồi nạp vào từng worker. Mình không cần bấm deploy.

![Sáu job của GitHub Actions trên main, gồm năm job kiểm tra và một job deploy](images/cd-workflow.png)

*Lượt chạy số 7 mất 3 phút 24 giây. Riêng bước triển khai và kiểm tra trên Kubernetes mất 2 phút 26 giây.*

Mình dùng [ba node Kubernetes v1.34.0](https://github.com/lazy128/uav-cloud-monitoring/blob/main/experiments/kind-cd/nodes.log) chạy trong Docker trên cùng một máy của GitHub. Mỗi worker ban đầu chạy một pod backend và một pod frontend. Ở lab này, mỗi backend vừa nhận MQTT vừa phục vụ API. Redis, Mosquitto và MinIO cùng nằm trong một pod trên worker thứ hai.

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

## Kiến trúc AWS · Ai được phép gửi lệnh cho UAV?

Mình muốn chia sẻ đường dẫn bản đồ để người khác theo dõi UAV, nhưng chỉ người có mã điều khiển mới được phép gửi lệnh quay về.

Trong [thiết kế AWS](https://github.com/lazy128/uav-cloud-monitoring/tree/main/infra/v2), mình tách quyền xem bản đồ khỏi quyền gửi lệnh. Muốn hiểu tại sao cần làm cả ở AWS lẫn FastAPI, cứ lần theo một lần bấm nút trên hình này.

![Sơ đồ v2 với CloudFront, WAF, ALB, ba lớp subnet, ECS, EMQX, Redis, RDS và cảnh báo](images/aws-v2.png)

*Bấm vào ảnh để xem từng cổng. Mỗi khung subnet đại diện cho một cặp subnet ở hai AZ. Sơ đồ mô tả cấu hình Terraform v2. Phần lab ngày 27/12 ghi rõ những thành phần mình đã dựng trên AWS.*

### Cùng một bản đồ, hai loại yêu cầu

Theo thiết kế đầy đủ, CloudFront lấy giao diện từ bucket S3 riêng qua OAC. Còn khi bấm cho UAV-01 quay về, trình duyệt gửi `POST /api/uavs/UAV-01/command`. Đường dẫn này đi qua WAF và CloudFront, tới ALB bằng HTTPS rồi mới vào FastAPI.

ALB chỉ nhận kết nối từ dải IP dành cho CloudFront và kiểm tra thêm một header bí mật. Đến đây mình biết request đã đi qua đúng đường vào. Còn người bấm nút có quyền hay không thì [FastAPI kiểm tra riêng](https://github.com/lazy128/uav-cloud-monitoring/blob/main/apps/backend/app/main.py).

Ở bản v2, bạn vẫn xem được bản đồ khi chưa nhập mã. Mở mục **Quyền điều khiển** rồi nhập mã thì tab đó mới gửi kèm mã khi ra lệnh hoặc lưu nhật ký. Tải lại trang là mã mất. Mình giữ cách này cho dữ liệu mô phỏng vì người vận hành vẫn dùng chung một mã, chưa có lịch sử thao tác theo từng người.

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

Mình thêm [GitHub Actions](https://github.com/lazy128/uav-cloud-monitoring/actions/workflows/checks.yml) để chạy test, build image và kiểm tra Terraform. Riêng workflow phát hành lên AWS ECS vẫn chạy thủ công và dùng OIDC lấy quyền tạm thời. Mình đã chạy CD trên cụm kind, chưa chạy workflow ECS này. Script cập nhật worker trước, rồi mới đến API. Nếu ECS tự quay về revision trước, dịch vụ vẫn có thể báo ổn định. Vì vậy script còn kiểm tra mã phiên bản đang chạy trước khi tải giao diện lên S3.

[Dashboard CloudWatch](https://github.com/lazy128/uav-cloud-monitoring/blob/main/infra/v2/observability.tf) gom tám cảnh báo. Chẳng hạn, nếu API bắt đầu trả nhiều lỗi 5xx, mình sẽ xem target nào không qua được health check, đối chiếu với lần phát hành gần nhất rồi xem log của task đó. SNS nhận thông báo khi cảnh báo bật và khi chỉ số trở lại bình thường.

### Phần nào đã kiểm tra?

Mình chạy 25 test backend, 9 test frontend, kiểm tra TypeScript và build giao diện. Terraform đã qua validate và hai bài test mô phỏng, một cho mạng, một cho toàn bộ cấu hình. [Hướng dẫn triển khai](https://github.com/lazy128/uav-cloud-monitoring/tree/main/infra/v2#readme) ghi các bước để kiểm tra tiếp trên AWS.

Khi chạy đầy đủ v2, mình muốn đo thêm hai điều. Một là độ trễ khi đi hết đường CloudFront → ALB → API. Hai là thời gian phục hồi nếu chính máy chạy EMQX gặp sự cố. Bản v2 có hai AZ nhưng vẫn dùng một broker, một NAT và mỗi kho dữ liệu chỉ có một máy.

*Sơ đồ dùng [bộ icon chính thức của AWS](https://aws.amazon.com/architecture/icons/). [Mở bản SVG](https://github.com/lazy128/uav-cloud-monitoring/blob/main/infra/v2/aws-v2.svg) để xem chi tiết.*

## Lab AWS · Đi thẳng vào S3 có đọc được file không?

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
