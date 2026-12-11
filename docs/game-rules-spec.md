# Exploding Kittens Online — Game Rules Specification (v2.0)

Tài liệu đặc tả luật chơi đã chốt và đồng bộ 100% với mã nguồn `@ek/engine` và `@ek/server`.

---

## 1. Bộ bài Original Edition (56 lá)

| Loại lá (`CardType`) | Tên tiếng Việt | SL / bộ | Đánh lẻ | Bị Nope | Dùng trong Combo |
|---|---|---:|:---:|:---:|:---:|
| `exploding_kitten` | Mèo Nổ | 4 | ❌ | ❌ | ❌ |
| `defuse` | Gỡ Bom | 6 | ❌ *(chỉ khi bốc Mèo Nổ)* | ❌ | ❌ |
| `nope` | Nope | 5 | ❌ *(chỉ trong cửa sổ Nope)* | ✅ | ❌ |
| `see_the_future` | Nhìn Tương Lai | 5 | ✅ | ✅ | ❌ |
| `skip` | Bỏ Lượt | 4 | ✅ | ✅ | ❌ |
| `attack` | Tấn Công | 4 | ✅ | ✅ | ❌ |
| `shuffle` | Xào Bài | 4 | ✅ | ✅ | ❌ |
| `favor` | Nhờ Vả | 4 | ✅ | ✅ | ✅ |
| `cat_tacocat` | Tacocat | 4 | ❌ | – | ✅ |
| `cat_cattermelon` | Cattermelon | 4 | ❌ | – | ✅ |
| `cat_hairy_potato_cat` | Mèo Khoai Tây Nhiều Lông | 4 | ❌ | – | ✅ |
| `cat_rainbow_ralphing_cat` | Mèo Nôn Cầu Vồng | 4 | ❌ | – | ✅ |
| `cat_beard_cat` | Mèo Có Râu | 4 | ❌ | – | ✅ |

---

## 2. Quy mô phòng & Hồ sơ bộ bài (`RuleProfile`)

Phòng hỗ trợ **2–9 người chơi** (tối đa 9 người):

| Profile ID | Số người | Số bộ Original | Tổng lá | Defuse thừa tối đa vào chồng rút |
|---|---:|---:|---:|---:|
| `original-1deck` | 2–5 | 1 bộ | 56 | 2 *(5 người thừa 1 → trộn 1)* |
| `original-2deck` | 6–9 | 2 bộ kết hợp | 112 | 4 *(9 người thừa 3 → trộn 3)* |

---

## 3. Chia bài khởi tạo (7 + 1 = 8 lá/người)

1. Rút hết toàn bộ `exploding_kitten` và `defuse` ra khỏi bộ bài.
2. Phát mỗi người **1 Defuse**.
3. Xáo phần bài còn lại, chia mỗi người **7 lá úp** → mỗi người cầm **8 lá** trên tay.
4. Trộn số Defuse thừa vào chồng rút theo giới hạn profile (`1 bộ`: tối đa 2; `2 bộ`: tối đa 4); cất phần dư.
5. Cho vào chồng rút số `exploding_kitten` bằng **`số người chơi − 1`**; cất phần dư.
6. Xáo kỹ chồng rút. Người đi trước mặc định ngẫu nhiên (chủ phòng có thể chỉ định trước trong Lobby).

### Bảng kiểm chứng cho 1 bộ Original (2–5 người)
| Số người | Defuse trộn vào bộ | Mèo Nổ trộn vào bộ | Chồng rút lúc bắt đầu |
|---:|---:|---:|---:|
| 2 | 2 | 1 | **35 lá** |
| 3 | 2 | 2 | **29 lá** |
| 4 | 2 | 3 | **23 lá** |
| 5 | 1 | 4 | **16 lá** |

---

## 4. Cấu trúc lượt & Hiệu ứng lá bài

- Không giới hạn số lá trên tay; hết bài trên tay vẫn bốc bình thường ở lượt kế tiếp.
- **Attack (cộng dồn):**
  - Đang đi lượt bình thường → kết thúc lượt, người kế tiếp phải đi **2 lượt**.
  - Đang bị Attack (`underAttack = true`) → kết thúc mọi lượt của mình, người kế tiếp đi **`số lượt chưa đi + 2`** (vd: bị 2 lượt đánh Attack ngay → **4 lượt**; đi xong 1 lượt còn 1 lượt rồi đánh Attack → **3 lượt**).
- **Skip:** Kết thúc **1 lượt** mà không phải bốc bài (muốn thoát 2 lượt Attack cần 2 lá Skip).
- **Shuffle:** Xào ngẫu nhiên chồng bài rút.
- **See the Future:** Bí mật xem tối đa 3 lá trên cùng chồng bài rút.
- **Favor (1 lá đánh lẻ):** Chọn 1 đối thủ còn bài; đối thủ tự chọn 1 lá trên tay đưa cho bạn trong **50 giây** (hết giờ tự lấy ngẫu nhiên).
- **Defuse:** Tự kích hoạt khi bốc phải Mèo Nổ. Người chơi nhập vị trí nguyên `1 … deckCount + 1` (`1` = trên cùng) và bấm **Đặt** trong **50 giây** (hết giờ đặt ngẫu nhiên). Không bị Nope.

---

## 5. Combo đặc biệt (chỉ áp dụng cho 5 loại lá Mèo + `Favor`)

Các lá chức năng khác (`Skip`, `Attack`, `Shuffle`, `See the Future`, `Nope`, `Defuse`) **không** được dùng trong combo.

- **Đôi (2 lá giống nhau — gồm cả 2 lá `Favor`):** Chọn 1 đối thủ còn bài → sau cửa sổ Nope, người đánh nhìn số lá bài úp của đối thủ và tự chọn 1 vị trí trong **50 giây** (hết giờ chọn ngẫu nhiên). Trong lúc đang bị chọn, đối thủ **vẫn có thể bấm Xáo tay hoặc kéo đổi vị trí bài thật trên server**.
- **Bộ 3 (3 lá giống nhau — gồm cả 3 lá `Favor`):** Chọn 1 đối thủ và gọi tên 1 loại lá (trừ Mèo Nổ). Nếu đối thủ có → đối thủ đưa đúng lá đó trong **50 giây** (hết giờ tự lấy). Nếu đối thủ **không có** → tự động lấy **ngẫu nhiên 1 lá** trên tay họ.
- **Combo 5 lá khác nhau:** 5 lá khác loại hoàn toàn thuộc nhóm **5 loại Mèo + `Favor`** → chọn lấy 1 lá bất kỳ từ chồng bỏ (không được lấy lại 1 trong 5 lá vừa đánh) trong **50 giây**.

---

## 6. Quy tắc Nope

- Mọi lá đã đánh đều vào chồng bỏ kể cả khi bị Nope.
- Cửa sổ `ReactionWindow` (**4 giây**, reset mỗi khi có Nope mới) **luôn mở** cho mọi hành động nopeable để không tiết lộ ai đang cầm Nope.
- **Không thể tự Nope** hành động / lá Nope ngay trước đó của chính mình.
- Tổng số Nope **lẻ** → hủy hiệu ứng; **chẵn** (Yup!) → hiệu ứng diễn ra bình thường.
- Không thể Nope `Exploding Kitten` hoặc `Defuse`.

---

## 7. Timeout, AFK, Disconnect & Phòng chờ

| Tham số | Giá trị | Hành vi |
|---|---:|---|
| Thời gian 1 lượt (`turnTimeoutMs`) | 60 giây | Hết giờ tự động bốc bài và tăng bộ đếm AFK |
| Loại do AFK (3 lượt liên tiếp) | 3 lượt | Hết giờ 3 lượt liên tiếp → bị loại (`afk`), bài trên tay vào chồng bỏ, rút 1 Mèo Nổ khỏi chồng rút (giữ nguyên thứ tự các lá còn lại). Mọi thao tác chủ động (kể cả bấm chọn / xáo bài trên tay) đều reset bộ đếm về 0. |
| Thời gian phản hồi (`responseTimeoutMs`) | 50 giây | Áp dụng cho Defuse, Favor, Đôi (chọn bài úp), Bộ 3 (đưa lá), Bộ 5 (chọn chồng bỏ) |
| Cửa sổ Nope (`nopeWindowMs`) | 4 giây | Reset mỗi khi có Nope mới |
| Session thiết bị (sliding TTL) | 10 phút | Gia hạn liên tục khi chơi và tính đủ 10 phút kể từ lúc disconnect |
| Chuyển quyền Host | 30 giây | Tự chuyển Host cho người kết nối vào sớm nhất nếu Host mất kết nối quá 30s |
| Hủy phòng khi còn 1 người | 10 phút / Ngay lập tức | Disconnect còn ≤ 1 người chờ 10 phút rồi hủy phòng; chủ động bấm Rời phòng giữa trận còn ≤ 1 người thì hủy ngay |
| Vào phòng giữa trận & Chết sớm | Cho phép | Người mới vào phòng đang chạy ngồi chờ ở Lobby cho ván sau; người bị loại khi còn ≥ 2 người sống có thể chọn **Ngồi xem tiếp** (có nút **Trở lại phòng**) hoặc **Trở lại phòng** ngay. |
