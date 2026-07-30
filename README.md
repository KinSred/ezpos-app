# EZPOS - Phần mềm Quản lý Bán hàng & Kho Hàng Hiện Đại

![EZPOS Preview](https://img.shields.io/badge/EZPOS-Point_of_Sale-blue) ![React](https://img.shields.io/badge/React-18-61DAFB?logo=react) ![Electron](https://img.shields.io/badge/Electron-Desktop-47848F?logo=electron) ![TailwindCSS](https://img.shields.io/badge/Tailwind-CSS-38B2AC?logo=tailwind-css)

**EZPOS** là một ứng dụng phần mềm quản lý bán hàng (POS - Point of Sale) đa nền tảng (Windows, macOS) được phát triển dựa trên các công nghệ web hiện đại. Ứng dụng được thiết kế tối ưu cho trải nghiệm mượt mà, tốc độ phản hồi cực nhanh (offline-first) với cơ sở dữ liệu nội bộ.

---

## 🌟 Các Tính Năng Nổi Bật (Features)

### 1. Bán Hàng & Thanh Toán (POS)
- Giao diện bán hàng trực quan, hỗ trợ mở nhiều đơn hàng (tab) cùng lúc.
- Hỗ trợ **quét mã vạch** để thêm sản phẩm cực nhanh.
- Đa dạng hình thức thanh toán: Tiền mặt, **Quét mã VietQR**, Ghi nợ, hoặc **Thanh toán kết hợp**.
- Hỗ trợ tích hợp **SePay** giúp nhận thông báo tự động khi khách chuyển khoản thành công.
- Tự động in hóa đơn (silent print) nhanh chóng, tuỳ chỉnh mẫu in linh hoạt.

### 2. Quản Lý Kho Hàng (Inventory)
- Quản lý danh sách sản phẩm, tồn kho, giá vốn, giá bán.
- Cảnh báo tồn kho thấp.
- Quản lý danh mục (Categories), lô hàng (Batches), và theo dõi biến động kho.
- Hỗ trợ xuất/nhập dữ liệu sản phẩm từ file Excel/CSV.

### 3. Quản Lý Khách Hàng & Công Nợ
- Theo dõi thông tin khách hàng, số điện thoại, điểm tích lũy.
- Ghi nhận và theo dõi **Công nợ (Debt)**, thanh toán một phần hoặc toàn bộ.
- Tính năng **Giá riêng (Special Prices)** cho từng khách hàng thân thiết.
- Tự động tích điểm, đổi điểm thưởng khi mua hàng.

### 4. Quản Lý Nhân Viên & Ca Làm Việc (Shifts)
- Phân quyền (Admin, Manager, Staff).
- Yêu cầu Mở ca / Kết ca làm việc đối với nhân viên thu ngân.
- Báo cáo chênh lệch tiền mặt cuối ca tự động.

### 5. Báo Cáo & Thống Kê
- Báo cáo doanh thu chi tiết theo ngày, tháng, hoặc khoảng thời gian tùy chọn.
- Biểu đồ thống kê trực quan.
- Thống kê phương thức thanh toán, công nợ, điểm tích lũy.

---

## 🛠️ Công Nghệ Sử Dụng (Tech Stack)

- **Frontend:** React 18, Vite, Tailwind CSS, Framer Motion (Animations), Lucide React (Icons).
- **Backend/Desktop:** Electron (Đóng gói ứng dụng Desktop cho Windows & macOS).
- **Database:** Dexie.js (IndexedDB) cho khả năng lưu trữ offline-first tốc độ cao, không cần mạng.
- **Hardware Integration:** Hỗ trợ giao tiếp máy in bill (Thermal Printer) trực tiếp.

---

## 🚀 Hướng Dẫn Cài Đặt & Khởi Chạy (Getting Started)

### Yêu cầu hệ thống:
- Node.js (khuyến nghị bản LTS)
- NPM hoặc Yarn

### 1. Cài đặt các gói phụ thuộc (Install Dependencies)
```bash
npm install
```

### 2. Chạy môi trường phát triển (Development)
Chạy ứng dụng dưới dạng web:
```bash
npm run dev
```

Chạy ứng dụng dưới dạng Desktop (Electron):
```bash
npm run electron:start
```

### 3. Đóng gói ứng dụng (Build & Release)
Đóng gói cho macOS (`.dmg` / `.zip`):
```bash
npm run electron:build:mac
```

Đóng gói cho Windows (`.exe`):
```bash
npm run electron:build:win
```
*Các bản cài đặt sau khi đóng gói sẽ nằm trong thư mục `release/`.*

---

## 💡 Ghi chú
- Ứng dụng được thiết kế theo hướng lưu trữ dữ liệu hoàn toàn ở máy người dùng (Local/IndexedDB) nhằm đảm bảo sự riêng tư và tốc độ tối đa cho các cửa hàng bán lẻ.
- Nên kết nối máy in hóa đơn (khổ 80mm hoặc 58mm) và đặt làm máy in mặc định để tính năng In hóa đơn hoạt động tốt nhất.

---
*Phát triển bởi đội ngũ EZ Manager. Cảm ơn bạn đã sử dụng!*
