[English](README.md) | [Tiếng Việt](README.vi.md)

# EzPOS
*(Thuộc Hệ sinh thái [EzManager](https://ezmanager.info.vn/))*

[![Phiên bản](https://img.shields.io/badge/ph%C3%A1t%20h%C3%A0nh-v1.0.5-2563eb)](https://github.com/KinSred/ezpos-app/releases/tag/v1.0.5)
[![Hệ sinh thái](https://img.shields.io/badge/EzManager-H%E1%BB%87%20sinh%20th%C3%A1i-1d4ed8)](https://ezmanager.info.vn/)
[![Tải xuống](https://img.shields.io/badge/t%E1%BA%A3i%20b%E1%BB%99%20c%C3%A0i-Windows%20%26%20macOS-047857)](https://ezmanager.info.vn/vi/ezpos/download)
[![React 19 + Electron 43](https://img.shields.io/badge/React%2019-Electron%2043-1d4ed8)](package.json)
[![Vite 8](https://img.shields.io/badge/Vite-8-646cff)](package.json)
[![CI](https://github.com/KinSred/ezpos-app/actions/workflows/verify.yml/badge.svg)](https://github.com/KinSred/ezpos-app/actions/workflows/verify.yml)

Phần mềm bán hàng desktop hoạt động ưu tiên ngoại tuyến cho cửa hàng bán lẻ — quản lý thanh toán tại quầy, tồn kho, công nợ khách hàng, ca làm việc, thanh toán VietQR và in hóa đơn nhiệt K80 trên cùng một máy.

**Tải bộ cài chính thức:** [Trang tải EzManager](https://ezmanager.info.vn/vi/ezpos/download) · [GitHub Releases (`v1.0.5`)](https://github.com/KinSred/ezpos-app/releases/latest) · [Lịch sử phát hành](RELEASES.md) · [Đánh giá & ưu tiên phát triển](docs/review.md)

Thu ngân có thể giữ nhiều giỏ hàng cùng lúc, quét mã vạch bằng máy quét USB hoặc điện thoại qua mạng nội bộ, áp dụng linh hoạt giá lẻ/lốc/sỉ và nhận tiền mặt, chuyển khoản, kết hợp hoặc ghi nợ. Chủ cửa hàng có thể kiểm tra hóa đơn, hoàn hàng nguyên tử, quản lý sổ nợ khách hàng, đối chiếu tiền cuối ca và lưu toàn bộ dữ liệu trực tiếp trong IndexedDB trên máy.

![Giao diện thanh toán đơn hàng EzPOS kèm mã VietQR minh họa](docs/screenshots/ezpos-checkout.webp)

> **Lưu ý giữa bản phát hành và nhánh `main`:** Phiên bản cài đặt desktop mới nhất là **`v1.0.5`** (`EZPOS.Setup.1.0.5.exe` cho Windows và `EZPOS-1.0.5.dmg` cho macOS). Nhánh `main` có thể chứa các bản vá bảo mật và pháp lý sau mốc `v1.0.5` chưa được đóng gói vào bộ cài.

## Tính năng chính

- **Lưu trữ cục bộ ưu tiên ngoại tuyến (IndexedDB / Dexie)**: Lưu danh mục hàng hóa, hóa đơn, biến động tồn kho, công nợ, điểm tích lũy và nhật ký ca ngay trên máy bán hàng, không phụ thuộc kết nối mạng liên tục.
- **Bán hàng nhanh & giữ nhiều giỏ**: Hỗ trợ giữ nhiều giỏ song song, tìm kiếm sản phẩm tiếng Việt thông minh không dấu theo từ khóa, quét mã vạch USB/HID và máy quét điện thoại qua mạng LAN (ghép nối bằng mã PIN 6 số), hỗ trợ bảng giá lẻ/lốc/sỉ, giá riêng theo khách, chiết khấu, khuyến mãi và phụ phí (`Ctrl+P` / `Cmd+P`).
- **Giao dịch thanh toán và hoàn hàng nguyên tử**: Ghi hóa đơn, trừ tồn kho, cập nhật công nợ và điểm thưởng trong cùng một giao dịch IndexedDB. Hoàn hàng, xóa đơn và chuyển nợ khôi phục số liệu nhất quán và chặn thao tác trùng lặp.
- **Thanh toán VietQR & in nhiệt K80**: Hiển thị mã VietQR chuyển khoản (tùy chọn kiểm tra giao dịch trực tuyến qua SePay — luôn xác nhận tiền đã vào tài khoản trước khi giao hàng), in hóa đơn nhiệt ESC/POS nguyên byte khổ 80mm có kiểm tra IP mạng LAN RFC 1918 và cổng `9100`, kèm in tem mã vạch dán sản phẩm 80mm.
- **Kho hàng, nhà cung cấp, công nợ & điểm thưởng**: Nhập kho và theo dõi giá vốn theo nhà cung cấp, ghi nhận khách mua chịu, thu nợ từng phần hoặc toàn bộ, chuyển công nợ giữa hai khách hàng và tùy chỉnh tỷ lệ tích/tiêu điểm thưởng.
- **Quản lý ca làm việc, báo cáo & Sao lưu v3**: Theo dõi mở/kết ca (hỗ trợ ca qua ngày), doanh thu theo từng phương thức thanh toán và xuất/nhập tệp Sao lưu JSON v3 có kiểm tra cấu trúc với tên tệp gắn ngày giờ địa phương.
- **Bảo vệ mã PIN nhân viên & ranh giới desktop**: Băm PIN bằng PBKDF2 (`600.000` vòng lặp), tự động khóa tạm khi nhập sai nhiều lần, bắt buộc đổi PIN mặc định, cô lập ranh giới IPC/máy in trên Electron và tích hợp liên kết Trung tâm Pháp lý & Quyền riêng tư EzManager (`v2026.5`).

## Công việc hằng ngày tại quầy

| Khi cần | Mở màn hình | Thao tác |
| --- | --- | --- |
| Phục vụ khách tiếp theo trong lúc chờ thanh toán | **Bán Lẻ (POS)** | Giữ giỏ hiện tại và mở một đơn hàng khác |
| Nhận hàng từ nhà cung cấp | **Kho Hàng** | Nhập kho, kiểm tra giá vốn và in tem mã vạch |
| Theo dõi khách mua chịu | **Công Nợ** | Xem lịch sử giao dịch, thu tiền nợ, chuyển nợ hoặc tra cứu điểm thưởng |
| Chốt sổ và đối chiếu cuối ca | **Báo Cáo** | Xem hóa đơn, hàng trả lại và doanh thu theo từng phương thức thanh toán |

## Dùng thử nhanh tại quầy (Dữ liệu mẫu)

Tải tệp `EZPOS.Setup.1.0.5.exe` (Windows) hoặc `EZPOS-1.0.5.dmg` (macOS) từ [bản phát hành mới nhất](https://github.com/KinSred/ezpos-app/releases/latest) hoặc [trang tải chính thức EzManager](https://ezmanager.info.vn/vi/ezpos/download).

Trên hồ sơ dữ liệu trống, mở ca nếu ứng dụng yêu cầu và đăng nhập tài khoản có quyền xem kho cùng báo cáo:

1. Trong **Kho Hàng**, tạo sản phẩm `"Cà phê"` giá bán lẻ `25.000 ₫` với tồn đầu `10` gói.
2. Vào **Bán Lẻ**, thêm `2` gói vào giỏ ở mức giá bán lẻ mặc định (không giảm giá, không phụ phí) và thanh toán `50.000 ₫` tiền mặt.
3. Mở **Báo Cáo** để đối chiếu hóa đơn `50.000 ₫`, sau đó quay lại **Kho Hàng** kiểm tra tồn kho còn đúng `8` gói.

## Kiến trúc tổng quan

```mermaid
flowchart LR
    Counter["Quầy Thu Ngân (Đa Giỏ Hàng, Quét Mã Vạch / Điện Thoại LAN)"] --> Services["Dịch Vụ Nghiệp Vụ Nguyên Tử (Thanh Toán, Giá Bán, Hoàn Hàng, Ca)"]
    Services --> DB["IndexedDB Cục Bộ qua Dexie (Sản Phẩm, Đơn Hàng, Công Nợ, Ca, Nhân Viên)"]
    Services --> Pay["Hộp Thoại VietQR & Tùy Chọn Đối Soát SePay Trực Tuyến"]
    Services --> Print["Hàng Đợi In & Bộ Mã ESC/POS / Raster (Khóa IP LAN RFC 1918 Cổng 9100)"]
    DB --> Backup["Sao Lưu v3 Kiểm Tra Cấu Trúc (JSON Cục Bộ + Tùy Chọn KVDB Không E2EE)"]
    DB --> Reports["Đối Soát Ca, Sổ Công Nợ & Báo Cáo Doanh Thu"]
    Print --> Desktop["Ứng Dụng Desktop Electron 43 (Ranh Giới IPC & Trình In Cục Bộ)"]
```

## Dữ liệu, sao lưu và bảo mật

- **Lưu cục bộ trên từng máy**: EzPOS lưu dữ liệu nghiệp vụ trong IndexedDB của thiết bị. Bản web phát triển và ứng dụng desktop Electron có vùng lưu trữ tách biệt; không mặc định dữ liệu tự đồng bộ khi cài sang máy khác.
- **Sao lưu thủ công JSON v3**: Trước khi đổi máy hoặc cài lại, vào **Cài Đặt → Sao lưu thủ công (JSON)** và lưu một bản an toàn ngoài máy quầy. Thao tác khôi phục sẽ thay thế toàn bộ dữ liệu hiện có — luôn sao lưu máy đích trước và đối chiếu lại số hóa đơn, tồn kho, dư nợ.
- **Đồng bộ đám mây ẩn danh tùy chọn (KVDB)**: Tắt mặc định và chỉ chạy khi người dùng chủ động bật. Hệ thống loại bỏ PIN và API key trước khi tải lên, nhưng dữ liệu đơn hàng và khách hàng **không được mã hóa đầu cuối**.
- **Thanh toán và in ấn**: Luôn kiểm thử trực tiếp với máy in và cấu hình thực tế của cửa hàng. Kiểm tra giao dịch trực tuyến (như SePay) cần kết nối mạng, và nhân viên cần xác nhận tiền đã vào tài khoản ngân hàng trước khi giao hàng khi dùng VietQR.

## Phát triển cục bộ và đóng gói Desktop

### Yêu cầu môi trường

- Node.js `24` (khớp môi trường CI trên GitHub Actions)
- npm `10+`

### Cài đặt và chạy

```bash
git clone https://github.com/KinSred/ezpos-app.git
cd ezpos-app
npm ci
npm run dev
```

Mở địa chỉ HTTPS cục bộ do Vite hiển thị. Máy chủ phát triển lắng nghe trên mạng nội bộ bằng chứng chỉ tự ký — chỉ sử dụng dữ liệu mẫu trên mạng tin cậy.

### Các lệnh hỗ trợ

| Lệnh | Mục đích |
| --- | --- |
| `npm run electron:start` | Khởi động đồng thời Vite và Electron (dừng `npm run dev` trước để trống cổng `5173`) |
| `npm run lint -- --deny-warnings` | Kiểm tra mã nguồn bằng Oxlint và chặn mọi cảnh báo |
| `npm test` | Chạy bộ kiểm thử đơn vị và toàn vẹn Node.js (`7` tệp, `79` bài test) |
| `npm run build` | Đóng gói bản web production vào thư mục `dist/` |
| `npm run electron:build:win` | Đóng gói bộ cài Windows NSIS vào thư mục `release/` |
| `npm run electron:build:mac` | Đóng gói bộ cài macOS `.dmg` vào thư mục `release/` |

## Cấu trúc dự án

```text
ezpos-app/
├── .github/workflows/verify.yml  # GitHub Actions CI (Node 24: Oxlint, node --test, Vite build)
├── build/                        # Biểu tượng ứng dụng desktop & script cài đặt Windows NSIS
├── docs/
│   ├── review.md                 # Đánh giá vận hành cửa hàng & ghi chú bảo trì
│   └── screenshots/              # Ảnh chụp giao diện EzPOS đã xác minh
├── electron/                     # Tiến trình chính Electron & cầu nối preload IPC an toàn
├── src/
│   ├── components/               # Logo, màn hình khóa & hộp thoại mở/kết ca dùng chung
│   ├── contexts/                 # Ngữ cảnh xác thực & quản lý PIN nhân viên
│   ├── core/print/               # Bộ mã hóa ESC/POS, dàn trang raster, adapter & hàng đợi in
│   ├── features/                 # Bán Lẻ, Kho Hàng, Công Nợ, Lịch Sử/Báo Cáo, Khuyến Mãi, Nhân Viên, Cài Đặt
│   ├── services/                 # Giao dịch nguyên tử checkoutService & refundService
│   ├── utils/                    # Sao lưu v3, đặt tên tệp backup địa phương, định dạng & tính giá
│   ├── App.jsx                   # Khung ứng dụng và điều hướng màn hình
│   └── db.js                     # Định nghĩa lược đồ Dexie / IndexedDB
├── test/                         # 7 bộ kiểm thử Node.js (backup, order, posIntegrity, pricing, printer, security)
├── package.json
├── RELEASES.md
├── README.md
└── README.vi.md
```

## Pháp lý, quyền riêng tư và hỗ trợ

EzPOS được phát hành miễn phí dưới dạng phần mềm bán hàng desktop ngoại tuyến bởi **EzManager Việt Nam** (`HỘ KINH DOANH CÔNG NGHỆ EZ MANAGER`).

- **Trung tâm Pháp lý & Quyền riêng tư (`v2026.5`)**: [Chính sách](https://ezmanager.info.vn/vi/policies) · [Điều khoản dịch vụ](https://ezmanager.info.vn/vi/terms) · [Chính sách bảo mật](https://ezmanager.info.vn/vi/privacy)
- **Báo lỗi kỹ thuật**: Mở issue tại [GitHub Issues](https://github.com/KinSred/ezpos-app/issues) kèm phiên bản, hệ điều hành, các bước tái hiện, kết quả mong đợi và thực tế — hãy che thông tin khách hàng và **tuyệt đối không đính kèm tệp sao lưu cửa hàng thật**.
- **Hỗ trợ trực tiếp**: `tribao.dev@gmail.com` · Zalo / Hotline: `0833 745 633`

## Hệ sinh thái EzManager

| Sản phẩm | Mô tả | Liên kết |
| --- | --- | --- |
| **EzManager Hub** | Cổng thông tin chính thức và tổng quan hệ sinh thái phần mềm | [ezmanager.info.vn](https://ezmanager.info.vn/) |
| **EzResort** | Nền tảng vận hành khu nghỉ dưỡng, khách sạn và lưu trú | [ezresort.info.vn](https://ezresort.info.vn/) |
| **EzPOS** | Phần mềm bán hàng desktop hoạt động ưu tiên ngoại tuyến *(kho mã này)* | [github.com/KinSred/ezpos-app](https://github.com/KinSred/ezpos-app) · [Tải bộ cài](https://ezmanager.info.vn/vi/ezpos/download) |
| **EzArrivals** | Tiện ích theo dõi chuyến bay đến sân bay | [arrivals.io.vn](https://arrivals.io.vn/) |
| **EzDistribution** | Giải pháp vận hành bán sỉ B2B và quản lý kho hàng | Hệ sinh thái EzManager (triển khai trực tiếp) |
| **EzBook** | Nền tảng vận hành đặt sân và lịch hẹn | [github.com/KinSred/ez-book](https://github.com/KinSred/ez-book) |
| **EzRecon** | Công cụ đối soát vận đơn & tiền COD cục bộ trên trình duyệt | [github.com/KinSred/ez-recon](https://github.com/KinSred/ez-recon) · [Bản chạy thử](https://kinsred.github.io/ez-recon/) |
| **EzQuant** | Hệ thống giao dịch thuật toán, kiểm thử lịch sử và quản trị rủi ro | [github.com/KinSred/ez-quant](https://github.com/KinSred/ez-quant) |
