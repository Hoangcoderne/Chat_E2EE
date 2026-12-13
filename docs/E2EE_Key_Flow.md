# Hướng Dẫn Cơ Chế Bảo Mật E2EE & Luồng Phân Phối Khóa Nhóm

Tài liệu này giải thích chi tiết hai cơ chế bảo mật cốt lõi được triển khai trong ứng dụng Chat E2EE:
1. **Phái sinh khóa bảo mật từ mật khẩu qua PBKDF2** (Hàm `deriveKeysFromPassword` trong `key-manager.js`).
2. **Luồng phân phối khóa nhóm qua ECDH** (Hàm mã hóa/giải mã trong `groupCrypto.js`).

---

## 1. Phái Sinh Khóa Từ Mật Khẩu (PBKDF2)

Khi người dùng nhập mật khẩu đăng nhập, ứng dụng không gửi mật khẩu thô lên server và không dùng trực tiếp mật khẩu để mã hóa dữ liệu. Thay vào đó, thiết bị của người dùng sử dụng thuật toán **PBKDF2** với kỹ thuật **Domain Separation** (Phân tách miền bảo mật) để sinh ra 2 khóa độc lập:
* **AuthKey**: Khóa dùng để gửi lên server để xác thực đăng nhập.
* **EncryptionKey**: Khóa mã hóa đối xứng (AES-GCM 256-bit) lưu tại local để bảo vệ các khóa cá nhân khác (ECDH/ECDSA Private Key). Khóa này **không bao giờ rời khỏi trình duyệt**.

```mermaid
graph TD
    Password[Mật khẩu người dùng nhập] --> KeyMaterial[Nguyên liệu khóa - PBKDF2 Material]
    SaltBuffer[Salt gốc ngẫu nhiên] --> SaltBytes[Mảng Bytes Salt]
    
    %% Domain Separation
    SaltBytes -->|Nối thêm 'auth'| AuthSalt[Auth Salt]
    SaltBytes -->|Nối thêm 'encrypt'| EncSalt[Encrypt Salt]
    
    %% Sinh khóa
    KeyMaterial & AuthSalt -->|PBKDF2 <br> 600,000 vòng băm <br> SHA-256| AuthKey[AuthKey <br> Gửi lên Server xác thực]
    KeyMaterial & EncSalt -->|PBKDF2 <br> 600,000 vòng băm <br> SHA-256| EncryptionKey[EncryptionKey <br> Khóa mã hóa đối xứng AES-GCM <br> Chỉ giữ ở Client]
```

### Tại sao cần sinh 2 khóa khác nhau?
Nếu dùng chung một khóa cho cả 2 mục đích, khi Server bị tấn công và rò rỉ dữ liệu xác thực (`AuthKey`), hacker sẽ đồng thời sở hữu luôn khóa giải mã (`EncryptionKey`), từ đó dễ dàng giải mã các dữ liệu nhạy cảm lưu ở Local của người dùng. Kỹ thuật ghép chuỗi `"auth"` và `"encrypt"` vào `salt` tạo ra hai muối khác nhau, làm cho đầu ra của 2 khóa hoàn toàn độc lập với nhau, bảo vệ chéo trong trường hợp một trong hai khóa bị lộ.

---

## 2. Luồng Phân Phối Khóa Nhóm (Group Key Flow)

Chat nhóm E2EE sử dụng cơ chế **Pairwise ECDH Key Wrapping** (Bọc khóa nhóm qua kênh ECDH tay đôi). Mọi tin nhắn trong nhóm được mã hóa/giải mã bằng một khóa đối xứng duy nhất gọi là **Group Key** (khóa AES-GCM 256-bit) để tối ưu hóa hiệu năng, và khóa này được trao đổi an toàn giữa các thành viên nhờ khóa công khai ECDH.

### Sơ đồ truyền khóa và mã hóa tin nhắn

```mermaid
sequenceDiagram
    actor Admin as Admin (Alice)
    participant Server as Server (CSDL)
    actor Member as Member (Bob)

    Note over Admin: 1. Sinh ngẫu nhiên Group Key (AES-GCM)
    Admin->>Admin: 2. ECDH(Admin_Private, Bob_Public) -> Shared Secret
    Admin->>Admin: 3. Mã hóa Group Key bằng Shared Secret
    Admin->>Server: 4. Gửi [encryptedGroupKey, iv, Admin_Public] lên Server
    Note over Server: Server chỉ lưu gói khóa mã hóa,<br/>hoàn toàn không có khóa giải mã.

    Note over Member: Khi vào phòng Chat nhóm
    Member->>Server: 5. Yêu cầu tải khóa nhóm cá nhân
    Server-->>Member: 6. Trả về gói khóa mã hóa + Admin_Public
    Member->>Member: 7. ECDH(Bob_Private, Admin_Public) -> Shared Secret
    Member->>Member: 8. Giải mã gói khóa -> Nhận Group Key thô
    Member->>Member: Cất Group Key vào RAM Cache phục vụ giải mã tin nhắn
```

---

## 3. Ví Dụ Cụ Thể

Giả sử nhóm chat gồm **Alice (Admin)**, **Bob (Thành viên)** và **Charlie (Thành viên)**.
* **Alice** sở hữu cặp khóa ECDH: $Pub_A$, $Priv_A$
* **Bob** sở hữu cặp khóa ECDH: $Pub_B$, $Priv_B$
* **Charlie** sở hữu cặp khóa ECDH: $Pub_C$, $Priv_C$

### Bước 1: Alice tạo group
1. Trình duyệt của Alice sinh ngẫu nhiên khóa nhóm: `K_group = "@AliceBobCharlieSuperSecretKey123"`
2. Alice lưu trữ khóa nhóm này tại local của mình để sử dụng.

### Bước 2: Alice phân phối khóa cho Bob và Charlie
* **Dành cho Bob**:
  1. Trình duyệt Alice lấy $Pub_B$ từ server.
  2. Tính toán Shared Secret tay đôi: $SS_{AB} = ECDH(Priv_A, Pub_B) \rightarrow "KeyAB\_999"$.
  3. Mã hóa `K_group`: $AES\text{-}GCM\text{ Encrypt}("KeyAB\_999", K\_group) \rightarrow "EncData\_Bob"$.
* **Dành cho Charlie**:
  1. Trình duyệt Alice lấy $Pub_C$ từ server.
  2. Tính toán Shared Secret tay đôi: $SS_{AC} = ECDH(Priv_A, Pub_C) \rightarrow "KeyAC\_888"$.
  3. Mã hóa `K_group`: $AES\text{-}GCM\text{ Encrypt}("KeyAC\_888", K\_group) \rightarrow "EncData\_Charlie"$.
* Alice gửi hai gói `"EncData\_Bob"` và `"EncData\_Charlie"` kèm theo Khóa công khai của cô ấy ($Pub_A$) lên Server để lưu trữ.

### Bước 3: Bob tham gia phòng chat và bắt đầu giao tiếp
1. Bob tải gói khóa `"EncData\_Bob"` cùng với Public Key người tạo là $Pub_A$ từ Server về.
2. Bob tính toán Shared Secret: $SS_{AB} = ECDH(Priv_B, Pub_A)$. Do tính chất toán học của mật mã đường cong elliptic (ECDH), khóa của hai bên tạo ra hoàn toàn đồng nhất: $SS_{AB} \equiv "KeyAB\_999"$.
3. Bob giải mã gói khóa: $AES\text{-}GCM\text{ Decrypt}("KeyAB\_999", "EncData\_Bob") \rightarrow K\_group$.
4. Bob cất `K_group` vào bộ nhớ đệm RAM.
5. Khi **Bob gửi tin nhắn** *"Chào cả nhóm"*, trình duyệt Bob dùng `K_group` để mã hóa tin nhắn thành chuỗi rác `"Zxcvbnm#123"` rồi gửi lên Server.
6. **Charlie** (nửa kia của nhóm) nhận tin nhắn `"Zxcvbnm#123"`, dùng `K_group` và giải mã trực tiếp đối xứng để khôi phục lại tin nhắn gốc *"Chào cả nhóm"*. 

---

## 4. Tóm Tắt Đặc Trưng Bảo Mật

* **Client-side Encryption / Zero-Knowledge**: Server đóng vai trò trung gian lưu trữ các gói dữ liệu khóa bị mã hóa và tin nhắn bị mã hóa, hoàn toàn không có khả năng đọc trộm bất kỳ thông tin gì.
* **Tối ưu Băng Thông**: Dữ liệu tin nhắn truyền đi chỉ cần mã hóa 1 lần duy nhất bằng AES đối xứng, thích hợp cho nhóm chat từ nhỏ tới cực lớn.
* **Non-extractable Key (đối với EncryptionKey)**: Khóa gốc mã hóa trong Session của người dùng được cấm xuất (`extractable: false`), ngăn chặn việc đánh cắp khóa thô thông qua các lỗ hổng tiêm mã độc (XSS).
