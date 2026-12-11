# M2: Báo cáo Trích xuất Asset (Original Edition)

## 1. Phương pháp trích xuất
- **Nguồn PDF:** `exploding-kittens-v1.2-es-ktv.pdf` (14 trang, A4 dọc, lưới 3×3).
- **Script:** [extract.py](file:///e:/GAME%20meono/tools/asset-extract/extract.py) (Python + PyMuPDF + Pillow).
- **Kỹ thuật:** Trích xuất trực tiếp **ảnh nhúng gốc (native embedded image)** bằng `doc.extract_image(xref)` — giữ nguyên 100% độ phân giải gốc **`685 × 1028 px`** (tỷ lệ ~2:3), không nén lại qua render trang, không dính dấu cắt hay khoảng trắng thừa, không chỉnh sửa artwork.

## 2. Kết quả kiểm tra
| Hạng mục | Yêu cầu Original | Đã trích xuất | Tranh duy nhất | Trạng thái |
|---|---:|---:|---:|---|
| Exploding Kitten | 4 | 4 | 4 | ✅ |
| Defuse | 6 | 6 | 6 | ✅ |
| Nope | 5 | 5 | 5 | ✅ |
| See the Future | 5 | 5 | 5 | ✅ |
| Skip | 4 | 4 | 4 | ✅ |
| Attack | 4 | 4 | 4 | ✅ |
| Shuffle | 4 | 4 | 4 | ✅ |
| Favor | 4 | 4 | 4 | ✅ |
| Cat Cards (5 loại × 4) | 20 | 20 | 5 (4 bản giống hệt/loại, đã đánh dấu `duplicateOf`) | ✅ |
| **Tổng mặt trước** | **56** | **56** | **41** | ✅ |
| Mặt sau (`card-back-01.png`) | 56 bản trên PDF | 1 file chuẩn hóa | 1 (đã xác minh SHA-256 giống hệt cả 56/56 bản) | ✅ |
| Logo UI | 1 | 1 (`logo-exploding-kittens.png`, 791×120) | 1 | ✅ |
| Hình ảnh chưa xác định | 0 | 0 | 0 | ✅ |

## 3. Kiểm tra Contact Sheet
Đã kiểm tra trực quan toàn bộ 57 asset trên [contact-sheet.png](file:///e:/GAME%20meono/tools/asset-extract/contact-sheet.png) (và bản web [contact-sheet.html](file:///e:/GAME%20meono/tools/asset-extract/contact-sheet.html)):
- Không thiếu lá bài nào (56/56 mặt trước + 1 mặt sau).
- Không có lá bị cắt mất viền hoặc lẹm vào minh họa.
- Không có lá bị xoay ngược (chữ đảo ngược ở đáy lá là thiết kế đối xứng gốc).
- Manifest đầy đủ tại [asset-manifest.json](file:///e:/GAME%20meono/apps/web/public/asset-manifest.json).

> [!CAUTION]
> Artwork thuộc bản quyền Exploding Kittens Inc. (bản fan print-and-play tiếng Tây Ban Nha). Giao diện đã gắn nhãn + tooltip tiếng Việt lên từng lá trong `CardView` mà không chỉnh sửa ảnh gốc; nếu triển khai công khai cần thay bằng bộ asset có bản quyền phù hợp.
