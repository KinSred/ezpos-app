# EZPOS

**Bán hàng, theo dõi tồn kho và quản lý công nợ cho cửa hàng bán lẻ.**

Thu ngân có thể giữ nhiều giỏ hàng cùng lúc, quét mã vạch và nhận tiền mặt hoặc chuyển khoản. Chủ cửa hàng có thể xem lại hóa đơn, đối chiếu tiền cuối ca và kiểm tra lượng hàng còn lại trên cùng một máy.

[Tải bản cài đặt](https://github.com/KinSred/ezpos-app/releases/latest) · [Lịch sử phát hành](RELEASES.md) · [Đánh giá và ưu tiên phát triển](docs/review.md) · [Báo lỗi](https://github.com/KinSred/ezpos-app/issues)

## Dùng thử tại quầy

Chọn tệp **.exe cho Windows** hoặc **.dmg cho macOS** trong mục Assets của bản phát hành. Mã trên nhánh `main` có thể chứa thay đổi chưa có trong bộ cài.

Trên máy thử với dữ liệu trống, mở ca nếu ứng dụng yêu cầu. Dùng tài khoản có quyền xem kho và báo cáo.

1. Trong **Kho Hàng**, tạo sản phẩm “Cà phê” với giá bán lẻ 25.000 đồng và tồn đầu 10 gói.
2. Vào **Bán Lẻ**, thêm 2 gói vào giỏ. Giữ nguyên giá bán lẻ, không áp dụng giảm giá hay phụ phí. Thanh toán bằng 50.000 đồng tiền mặt.
3. Mở **Báo Cáo** để tìm hóa đơn 50.000 đồng. Quay lại **Kho Hàng** và kiểm tra còn 8 gói.

## Các công việc hằng ngày

| Khi cần | Mở | Thao tác |
| --- | --- | --- |
| Phục vụ khách tiếp theo trong lúc chờ thanh toán | Bán Lẻ | Giữ giỏ hiện tại và mở đơn khác |
| Nhận hàng từ nhà cung cấp | Kho Hàng | Nhập hàng, kiểm tra giá vốn và in tem mã vạch |
| Theo dõi khách mua chịu | Công Nợ | Xem lịch sử giao dịch, ghi nhận số tiền đã trả và kiểm tra dư nợ |
| Đối chiếu cuối ca | Báo Cáo | Xem hóa đơn, hàng trả lại và doanh thu theo phương thức thanh toán |

## Dữ liệu và thiết bị

EZPOS lưu dữ liệu nghiệp vụ trong IndexedDB trên thiết bị. Bản web và ứng dụng desktop có vùng lưu trữ riêng. Đừng mặc định rằng dữ liệu sẽ xuất hiện trên máy khác khi cài lại ứng dụng.

- **Trước khi đổi máy**, vào **Cài Đặt → Sao lưu thủ công (JSON)**. Lưu một bản ngoài máy bán hàng và giới hạn người có thể đọc tệp vì tệp chứa dữ liệu cửa hàng.
- **Khôi phục sẽ thay thế dữ liệu hiện tại.** Hãy sao lưu máy đích trước. Thử trên máy riêng và đối chiếu số hóa đơn, tồn kho và dư nợ trước khi chuyển quầy.
- **Thanh toán và in ấn** cần được thử với cấu hình thực tế. Các dịch vụ trực tuyến như SePay cần kết nối mạng. Khi hiển thị mã VietQR, hãy kiểm tra tiền đã vào tài khoản trước khi giao hàng.

## Phát triển

Dự án dùng React 19, Vite 8, Tailwind CSS 4, Dexie và Electron. Dùng Node.js 24 và npm để chạy cùng môi trường với CI.

~~~sh
git clone https://github.com/KinSred/ezpos-app.git
cd ezpos-app
npm ci
npm run dev
~~~

Mở địa chỉ HTTPS do Vite hiển thị. Máy chủ phát triển lắng nghe trên mạng nội bộ và sử dụng chứng chỉ tự ký. Chỉ dùng dữ liệu mẫu trên mạng tin cậy.

| Lệnh | Mục đích |
| --- | --- |
| npm run electron:start | Khởi động cả Vite và Electron. Dừng phiên dev trước để trống cổng 5173 |
| npm run lint -- --deny-warnings | Kiểm tra mã bằng Oxlint |
| npm test | Chạy bộ kiểm thử Node.js |
| npm run build | Tạo bản web trong thư mục dist |
| npm run electron:build:win | Đóng gói trên Windows vào thư mục release |
| npm run electron:build:mac | Đóng gói trên macOS vào thư mục release |

Bắt đầu từ [App.jsx](src/App.jsx) để xem điều hướng, [features](src/features) để tìm màn hình và [db.js](src/db.js) để xem cấu trúc dữ liệu. Hai luồng cần đối chiếu khi thay đổi nghiệp vụ là [thanh toán](src/services/checkoutService.js) và [hoàn hàng](src/services/refundService.js). Xem thêm [in hóa đơn](src/core/print), [sao lưu](src/utils/backup.js) và [kiểm thử](test).

Khi báo lỗi, ghi phiên bản, hệ điều hành, các bước tái hiện, kết quả mong đợi và kết quả thực tế. Hãy che thông tin khách hàng và không đính kèm bản sao lưu thật trên GitHub.
