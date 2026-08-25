# 🚀 Google Cloud Storage (GCS) Monitoring Dashboard & API

Hệ thống backend API & giao diện Dashboard hiện đại phục vụ giám sát dung lượng, số lượng tệp và xu hướng tăng trưởng theo chuỗi thời gian (Time Series) cho bucket **`daithuan-dms-media`** (GCP Project: **`daithuan-dms`**) kết nối trực tiếp với **Google Cloud Monitoring API v3**.

---

## 📌 1. Các Tính Năng Nổi Bật (Key Features)

1. **Kết Nối Trực Tiếp Google Cloud Monitoring API v3:**
   - Sử dụng OAuth2 RS256 Token Minting nguyên bản (0 dependencies nặng), tự động quay vòng và cache token.
   - Truy vấn metric descriptors:
     - `storage.googleapis.com/storage/total_bytes`: Dung lượng lưu trữ theo từng tầng (Storage Classes).
     - `storage.googleapis.com/storage/total_object_count`: Tổng số lượng file trong bucket.
     - `storage.googleapis.com/network/sent_bytes_count` & `received_bytes_count`: Lưu lượng băng thông mạng Egress/Ingress.
     - `storage.googleapis.com/api/request_count`: Tần suất gọi các phương thức API (GET, PUT, LIST, DELETE).

2. **Dashboard Giao Diện Hiện Đại (Dark Mode + Glassmorphism):**
   - **4 KPI Cards Tự Động Tính Toán:** Tổng dung lượng (B/KB/MB/GB/TB), Tổng số tệp, Chi phí ước tính theo Tier GCP, Tỷ lệ tăng trưởng 30 ngày.
   - **Biểu Đồ Chuỗi Thời Gian Tương Tác (Area Chart):** Lọc theo các mốc 24h, 7 ngày, 30 ngày, 90 ngày, 1 năm với gradient cyan/indigo mượt mà.
   - **Phân Bổ Tầng Lưu Trữ (Donut Chart):** Tỷ lệ Standard, Nearline, Coldline, Archive.
   - **Lưu Lượng Mạng & Tần Suất Gọi API (Bar Chart):** Thống kê Egress/Ingress và số lượng calls.
   - **Banner Chẩn Đoán Phân Quyền IAM:** Tự động phát hiện lỗi 403 / 200, cung cấp lệnh `gcloud` và link GCP Console một chạm.
   - **Xuất Dữ Liệu:** Hỗ trợ xuất dữ liệu ra file CSV và JSON.
   - **Tự Động Đồng Bộ:** Tùy chọn tự động refresh sau mỗi 30s, 1 phút, 5 phút.

---

## ⚙️ 2. Hướng Dẫn Cấu Hình Phân Quyền GCP (IAM Prerequisites)

Để kết nối và lấy dữ liệu thật (Live Data) từ Google Cloud Monitoring API:

### Cách 1: Qua Google Cloud Console
1. Truy cập **APIs & Services** $\rightarrow$ [Bật Google Cloud Monitoring API](https://console.cloud.google.com/apis/library/monitoring.googleapis.com?project=daithuan-dms).
2. Truy cập **IAM & Admin** $\rightarrow$ Tìm Service Account:
   `dms-backend-sa@daithuan-dms.iam.gserviceaccount.com`
3. Nhấn **Edit Principal** $\rightarrow$ **Add Another Role** $\rightarrow$ Chọn **`Monitoring Viewer`** (`roles/monitoring.viewer`) $\rightarrow$ Lưu.

### Cách 2: Qua gcloud CLI (Nhanh nhất)
```bash
# Gán role Monitoring Viewer cho Service Account
gcloud projects add-iam-policy-binding daithuan-dms \
  --member="serviceAccount:dms-backend-sa@daithuan-dms.iam.gserviceaccount.com" \
  --role="roles/monitoring.viewer"
```

---

## 🛠️ 3. Khởi Chạy Dự Án (Getting Started)

### Cài đặt dependencies:
```bash
cd /Users/thuongtamduy/.gemini/antigravity-ide/scratch/gcs-monitoring
npm install
```

### Cấu hình biến môi trường (`.env`):
```env
PORT=3000
GCP_PROJECT_ID=daithuan-dms
GCS_BUCKET_NAME=daithuan-dms-media
GOOGLE_APPLICATION_CREDENTIALS=/Users/thuongtamduy/Documents/source/denolith/secrets/gc-key.json
GCS_CREDENTIALS=/Users/thuongtamduy/Documents/source/denolith/secrets/gc-key.json
```

### Chạy Dashboard:
```bash
# Khởi chạy server production
npm start

# Hoặc khởi chạy chế độ phát triển (Auto reload)
npm run dev
```
Mở trình duyệt tại: **`http://localhost:3000`**

---

## 📡 4. Danh Sách REST API Endpoints

| Phương thức | Endpoint | Mô tả |
| :--- | :--- | :--- |
| `GET` | `/api/gcs/health` | Kiểm tra tình trạng kết nối GCP Monitoring API & quyền IAM |
| `GET` | `/api/gcs/overview` | Lấy dữ liệu tổng quan: tổng dung lượng, số tệp, chi phí ước tính |
| `GET` | `/api/gcs/timeseries?timeframe=30d` | Lấy chuỗi thời gian dung lượng & số file (`24h`, `7d`, `30d`, `90d`, `1y`) |
| `GET` | `/api/gcs/network?timeframe=7d` | Lấy lưu lượng Egress, Ingress và số lượng API Calls |
| `POST`| `/api/gcs/sync` | Kích hoạt quét và làm mới tức thời dữ liệu từ GCP |
