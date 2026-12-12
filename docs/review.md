# Đánh giá EZPOS từ góc nhìn cửa hàng và người bảo trì

Ngày 12/12/2026 · Mốc mã nguồn ban đầu [44b4ab3](https://github.com/KinSred/ezpos-app/commit/44b4ab3)

**Khuyến nghị thử tại một quầy với dữ liệu mẫu trước khi chuyển dữ liệu thật.** Điểm mạnh của EZPOS là có thể đối chiếu một lần bán với hóa đơn, tồn kho và công nợ. Với cửa hàng có nhiều máy, cần xác minh riêng việc hai quầy cùng bán một mặt hàng. Kiểm thử giao dịch trong một cơ sở dữ liệu chưa chứng minh được khả năng phối hợp giữa các máy.

## Những gì đã kiểm tra

| Góc nhìn | Quan sát | Ý nghĩa |
| --- | --- | --- |
| Khách truy cập GitHub | Bản phát hành v1.0.5 có cả EXE và DMG. README cũ ghi React 18 và chưa hướng dẫn kiểm tra kết quả bán thử. | Trang giới thiệu mới đưa đường dẫn tải và bài thử lên đầu, tách hướng dẫn lập trình xuống dưới. |
| Chủ cửa hàng | [Chức năng sao lưu](../src/utils/backup.js) đọc các bảng trong cùng giao dịch. Tệp JSON chứa dữ liệu của cửa hàng. | Tên tệp mới dùng ngày và giờ địa phương để dễ chọn đúng bản. Cần kiểm tra cả khả năng phục hồi trên máy khác. |
| Thu ngân | [Kiểm thử giao dịch](../test/posIntegrity.test.js) bao gồm hai lần bán tranh nhau đơn vị tồn cuối và hoàn lại đơn đã hoàn đủ. | Có cơ sở để kiểm tra hồi quy khi sửa luồng bán và trả hàng. Vẫn cần thử thao tác thật qua giao diện. |
| Người bảo trì | [Hộp thoại thanh toán](../src/features/pos/components/CheckoutConfirmationModal.jsx) dài hơn 1.100 dòng. [App.jsx](../src/App.jsx) nhập trực tiếp nhiều màn hình. | Thay đổi thanh toán cần được kiểm tra độc lập. Bản web hiện tải cả mã của các màn hình chưa mở. |

## Thứ tự triển khai đề xuất

1. **Trước khi dùng dữ liệu thật** — thử xuất JSON, khôi phục trên hồ sơ trống rồi đối chiếu hóa đơn, từng mã hàng và dư nợ. Thử một ca có trả hàng và mất kết nối máy in. Chỉ nghiệm thu khi in lại không sinh đơn mới và số tiền kết ca khớp sổ thử.
2. **Trước bản cài tiếp theo** — tự động hóa bài bán thử trong README trên trình duyệt. Kiểm tra lại sau khi tải lại trang, sau đó hoàn một gói. Với dữ liệu thử ban đầu, tồn cuối phải là 9 gói và giá trị bán sau hoàn là 25.000 đồng. Thử riêng bộ cài Windows và macOS với máy in thực tế.
3. **Tối ưu thời gian mở quầy** — đo thời gian từ lúc mở ứng dụng đến khi quét được mã đầu tiên trên cùng máy qua 5 lần khởi động. Thử tải màn hình báo cáo theo nhu cầu. So sánh trung vị và kích thước tải ban đầu với mốc JavaScript khoảng 1,66 MB trước gzip, 454 kB sau gzip. Kiểm tra khả năng mở báo cáo khi mất mạng trước khi áp dụng.

## Phạm vi xác minh

Đợt này khảo sát cấu trúc dự án, đọc các phần liên quan đến thay đổi, chạy Oxlint, 79 bài kiểm thử Node.js và build web trên Windows với Node.js 24. Chưa kiểm tra từng dòng mã, chạy giao dịch ngân hàng thật, thử máy in, cài ứng dụng trên hai hệ điều hành hoặc xác nhận quy trình vận hành nhiều quầy.
