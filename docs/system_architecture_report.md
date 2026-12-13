# BÁO CÁO CHI TIẾT KIẾN TRÚC HỆ THỐNG DỰ ÁN SecureChat E2EE

Báo cáo này mô tả chi tiết kiến trúc, cấu trúc cơ sở dữ liệu và **từng luồng nghiệp vụ bảo mật** của dự án Chat mã hóa đầu cuối (E2EE - End-to-End Encryption). Bản mô tả này được diễn giải bằng ngôn ngữ trực quan, dễ hiểu nhất nhưng vẫn đảm bảo tính kỹ thuật chính xác.

---

## 1. TỔNG QUAN VỀ KIẾN TRÚC HỆ THỐNG
Dự án được xây dựng theo mô hình **Client-Server kết hợp Real-time song song** với kiến trúc **Mã hóa đầu cuối (End-to-End Encryption - E2EE)**.

```mermaid
graph TD
    subgraph Client A (Trình duyệt)
        A_RAM[Bộ nhớ RAM: Private Keys]
        A_UI[Giao diện Chat]
        A_Crypto[Mã hóa/Giải mã: Web Crypto API]
    end
    
    subgraph Server (Node.js/Express)
        S_Socket[Socket.io Server - Relay tin nhắn]
        S_Http[Express REST API - Xác thực & Quản lý]
    end

    subgraph Database (MongoDB)
        DB[(Lưu trữ User, Friendship, Groups, Ciphertexts)]
    end

    subgraph Client B (Trình duyệt)
        B_RAM[Bộ nhớ RAM: Private Keys]
        B_UI[Giao diện Chat]
        B_Crypto[Mã hóa/Giải mã: Web Crypto API]
    end

    A_UI <--> A_Crypto
    B_UI <--> B_Crypto
    A_Crypto <-->|Gửi Ciphertext qua Socket.io| S_Socket
    B_Crypto <-->|Gửi Ciphertext qua Socket.io| S_Socket
    S_Socket <--> DB
    S_Http <--> DB
```

### Nguyên tắc E2EE cốt lõi:
- **Server không có mắt:** Server Node.js và CSDL MongoDB chỉ làm nhiệm vụ lưu trữ và chuyển tải **tin nhắn đã được mã hóa (Ciphertext)**. Server tuyệt đối **không sở hữu khóa giải mã** và không thể đọc trộm nội dung tin nhắn.
- **Client xử lý mật mã:** Quá trình sinh cặp khóa, mã hóa (Encryption), giải mã (Decryption) và ký số (Signing) toàn bộ diễn ra tại trình duyệt của người dùng thông qua **Web Crypto API** (mã nguồn chạy trực tiếp trên máy client).

---

## 2. NGUYÊN LÝ MẬT MÃ (DỄ HIỂU THỰC TẾ)
Hệ thống sử dụng các phép toán mật mã học giống như các ứng dụng lớn (Signal, WhatsApp) nhưng được tối giản hóa cho môi trường web:

### A. Phái sinh khóa từ mật khẩu (PBKDF2)
Khi người dùng nhập mật khẩu đăng ký/đăng nhập, trình duyệt không gửi trực tiếp mật khẩu đó đi. Thay vào đó, nó chạy thuật toán **PBKDF2** lặp lại **600.000 vòng** với một chuỗi ngẫu nhiên (gọi là `Salt`) để sinh ra:
1. **Khóa Đăng nhập (AuthKey):** Gửi lên server để đăng nhập.
2. **Khóa Mã hóa (EncryptionKey):** Luôn được giấu kín ở trình duyệt, dùng để khóa/mở khóa các chìa khóa bảo mật cá nhân (Key Wrapping).
> [!NOTE]
> **Domain Separation:** Việc tạo ra hai khóa khác nhau từ cùng một mật khẩu bằng cách gắn thêm nhãn `"auth"` và `"encrypt"` giúp hệ thống an toàn hơn. Nếu hacker chiếm được khóa đăng nhập trên server, họ vẫn không thể có khóa giải mã tin nhắn.

### B. Trao đổi khóa bảo mật (ECDH P-256)
Làm thế nào để hai bạn tự tạo ra một mật khẩu đối xứng chung để chat với nhau mà không cần gửi mật khẩu đó trực tiếp qua mạng (nơi có thể bị nghe lén)?
- **ECDH** tạo ra cơ chế:
  - Bạn A dùng **Khóa riêng tư của A** + **Khóa công khai của B** = *Mật khẩu chung (Shared Secret)*.
  - Bạn B dùng **Khóa riêng tư của B** + **Khóa công khai của A** = *Mật khẩu chung (Shared Secret)*.
- Kết quả phép tính của hai bên cho ra chính xác cùng một kết quả. Từ mật khẩu chung này, Client tự tạo thành khóa đối xứng **AES-GCM 256-bit** để mã hóa từng tin nhắn.

### C. Chữ ký số đảm bảo chống giả mạo (ECDSA)
- Để tránh việc "kẻ đứng giữa" (ví dụ: hacker chiếm server) tự gửi tin nhắn giả mạo danh nghĩa của người khác, Client dùng khóa **ECDSA** riêng tư ký vào tin nhắn trước khi mã hóa.
- Phía nhận sẽ dùng khóa công khai của người gửi để kiểm tra chữ ký. Nếu chữ ký hợp lệ, ứng dụng hiển thị chiếc tích xanh lá cây, xác nhận tin nhắn này chắc chắn do chính chủ gửi.

---

## 3. CƠ SỞ DỮ LIỆU (DATABASE SCHEMAS)
Hệ thống bao gồm **6 mô hình dữ liệu (Mongoose Models)** chính tại `src/models`:

1. **User (Người dùng - `User.js`):**
   - `username`: Tên đăng nhập duy nhất (`unique: true`, `trim: true`).
   - `salt`: Chuỗi ngẫu nhiên (Base64) phục vụ thuật toán PBKDF2 phái sinh khóa tại Client.
   - `authKeyHash`: Bản lưu hash (bcrypt) của AuthKey dùng để xác thực đăng nhập trên Server.
   - `publicKey`: Khóa công khai ECDH (spki Base64) để người dùng khác tạo Shared Secret gửi tin nhắn E2EE.
   - `signingPublicKey`: Khóa công khai ECDSA (spki Base64) để mọi người xác thực chữ ký số.
   - `encryptedPrivateKey` & `iv`: Khóa riêng tư ECDH được mã hóa bằng EncryptionKey (AES-GCM).
   - `encryptedSigningPrivateKey` & `signingIv`: Khóa riêng tư ECDSA được mã hóa bằng EncryptionKey (AES-GCM).
   - `recoveryKeyHash`: Hash bcrypt của chuỗi Recovery Key phục vụ khôi phục tài khoản.
   - `encryptedPrivateKeyByRecovery` & `recoveryIv`: Khóa riêng tư ECDH backup bằng Recovery Key.
   - `encryptedSigningPrivateKeyByRecovery` & `recoverySigningIv`: Khóa riêng tư ECDSA backup bằng Recovery Key.
   - `notifications`: Mảng subdocument thông báo (`NotificationSchema`: `content`, `type`, `createdAt`).
   - `createdAt`: Thời gian tạo tài khoản.

2. **Message (Tin nhắn cá nhân 1-1 - `Message.js`):**
   - `sender` & `recipient`: ObjectId tham chiếu đến bảng `User`.
   - `encryptedContent`: Nội dung tin nhắn đã mã hóa đối xứng (AES-GCM ciphertext).
   - `iv`: Giá trị ngẫu nhiên dùng kèm khi mã hóa tin nhắn.
   - `signature`: Chữ ký số ECDSA (ký trên plaintext trước khi mã hóa).
   - `read`: Trạng thái đã xem/đọc (`true` / `false`).
   - `reactions`: Mảng cảm xúc (`ReactionSchema`: `emoji`, `userId`).
   - `replyTo`: Đối tượng trích dẫn tin nhắn trả lời (`messageId`, `senderName`, `encryptedContent`, `iv`).
   - `timestamp`: Thời gian gửi tin nhắn.

3. **Group (Nhóm chat - `Group.js`):**
   - `name`: Tên nhóm chat (tối đa 50 ký tự).
   - `creator`: ObjectId người tạo nhóm (Admin ban đầu).
   - `admins`: Mảng ObjectId danh sách Admin quản lý nhóm.
   - `members`: Danh sách thành viên (`MemberSchema`):
     - `userId`: ObjectId thành viên.
     - `encryptedGroupKey`: Khóa đối xứng nhóm (Group Key AES-GCM) đã được mã hóa bằng Shared Secret ECDH của thành viên đó với Admin.
     - `keyIv`: Giá trị IV dùng cho bản mã hóa Group Key.
     - `keyHolderId`: ObjectId của Admin/người đã cấp và mã hóa khóa cho thành viên này.
   - `createdAt`: Thời gian tạo nhóm.

4. **GroupMessage (Tin nhắn nhóm chat - `GroupMessage.js`):**
   - `groupId`: ObjectId tham chiếu đến bảng `Group`.
   - `sender`: ObjectId người gửi tin nhắn.
   - `type`: Loại tin nhắn (`'message'` - tin nhắn thường mã hóa E2EE, hoặc `'system'` - thông báo sự kiện hệ thống).
   - `systemText`: Nội dung văn bản thô cho thông báo hệ thống (nếu `type = 'system'`).
   - `encryptedContent` & `iv`: Nội dung mã hóa bằng Group Key (nếu `type = 'message'`).
   - `signature`: Chữ ký số ECDSA của người gửi.
   - `readBy`: Danh sách ObjectId các thành viên đã đọc tin nhắn.
   - `reactions`: Mảng cảm xúc (`ReactionSchema`: `emoji`, `userId`).
   - `replyTo`: Đối tượng trả lời tin nhắn (`messageId`, `senderName`, `encryptedContent`, `iv`).
   - `timestamp`: Thời gian gửi tin nhắn nhóm.

5. **Friendship (Quan hệ bạn bè - `Friendship.js`):**
   - `requester`: ObjectId người gửi lời mời kết bạn.
   - `recipient`: ObjectId người nhận lời mời.
   - `status`: Trạng thái mối quan hệ (`'pending'`, `'accepted'`, `'blocked'`).
   - `createdAt`: Thời gian tạo yêu cầu kết bạn (cặp `requester` - `recipient` là duy nhất).

6. **RefreshToken (Phiên xác thực - `RefreshToken.js`):**
   - `userId`: ObjectId người dùng sở hữu token.
   - `tokenHash`: Chuỗi Hash (SHA-256) của Refresh Token.
   - `expiresAt`: Thời điểm hết hạn (tự động xóa khỏi DB qua MongoDB TTL Index).
   - `revoked`: Trạng thái bị thu hồi (`true` / `false`).
   - `createdAt`: Thời gian phát hành token.

---

## 4. CHI TIẾT TỪNG LUỒNG HOẠT ĐỘNG TRONG DỰ ÁN

Đây là phần mô tả trực quan và chi tiết nhất về hoạt động thực sự diễn ra trong hệ thống:

```
Luồng 1: Đăng ký (Tạo "Hòm thư khóa")
Luồng 2: Đăng nhập (Mở "Hòm thư khóa")
Luồng 3: Kết bạn & Handshake song phương (Trao đổi khóa công khai)
Luồng 4: Gửi - Relay - Nhận tin nhắn (Mã hóa đầu cuối E2EE + Ký số)
Luồng 5: Bảo mật Nhóm chat (Phân phối Khóa đối xứng Nhóm)
```

---

### LUỒNG 1: ĐĂNG KÝ (TẠO HÒM THƯ KHÓA CÁ NHÂN)
Khi bạn điền Form Đăng ký trên Web:

```
[Người dùng nhập: User + Pass]
              │
              ▼
[Client: Tạo chuỗi muối Salt]
              │
              ├─► PBKDF2 ──► Phái sinh ra: AuthKey & EncryptionKey
              │
              ├─► Sinh cặp khóa bí mật/công khai ECDH (Mã hóa)
              ├─► Sinh cặp khóa bí mật/công khai ECDSA (Chữ ký số)
              │
              ├─► Dùng EncryptionKey mã hóa hai Khóa bí mật (ECDH/ECDSA Priv)
              │
              ▼
    [Gửi toàn bộ gói dữ liệu lên Server lưu vào DB]
```

- **Bước 1 (Client):** Tạo một chuỗi byte ngẫu nhiên `salt`.
- **Bước 2 (Client):** Phái sinh mật khẩu cùng `salt` qua PBKDF2 thành:
  - `AuthKey` (Khóa dùng để chứng thực đăng nhập).
  - `EncryptionKey` (Khóa đối xứng bảo vệ mã khóa).
- **Bước 3 (Client):** Tự sinh ra 2 cặp khóa (Mã khóa và Chữ ký):
  - Cặp ECDH (Khóa công khai gửi mọi người, Khóa riêng tư giữ lại).
  - Cặp ECDSA (Khóa công khai để xác thực, Khóa riêng tư để ký).
- **Bước 4 (Client):** Sử dụng `EncryptionKey` để mã hóa Khóa riêng tư ECDH và Khóa riêng tư ECDSA. Lúc này chúng biến thành mớ ký tự lộn xộn (được gọi là Key Wrapping).
- **Bước 5 (Client):** Sinh thêm 1 chuỗi phục hồi ngẫu nhiên (`Recovery Key`). Mã hóa lại 2 khóa riêng tư đó bằng Recovery Key làm phương án back-up.
- **Bước 6 (Client -> Server):** Gửi gói dữ liệu lên Server chứa: `username`, `salt`, `authKeyHash` (được hash bởi bcrypt), các khóa công khai (`publicKey`, `signingPublicKey`), và các bản mã hóa bảo vệ khóa riêng tư (`encryptedPrivateKey`, `encryptedSigningPrivateKey`, v.v.).
- **Server nhận:** Chỉ việc ghi tất cả các trường trên vào MongoDB. Server không hề biết mật khẩu gốc, cũng không hề biết khóa riêng tư thật sự của người dùng.

---

### LUỒNG 2: ĐĂNG NHẬP (TRUY XUẤT VÀ GIẢI MÃ KHÓA TRONG BỘ NHỚ RAM)
Khi bạn đăng nhập từ một thiết bị mới hoặc F5 lại trang:

```
  Client                          Server (Mongoose/MongoDB)
    │                                         │
    ├───── 1. Lấy chuỗi muối (Salt) ─────────►│
    │◄──── 2. Trả về Salt ────────────────────┤
    │                                         │
[PBKDF2 phái sinh AuthKey & EncryptionKey]   │
    │                                         │
    ├───── 3. Gửi username + hash(AuthKey) ──►│ (Xác thực khớp authKeyHash)
    │◄──── 4. Trả về Gói khóa đã mã hóa ──────┤ (JWT + private keys bọc trong AES)
    │                                         │
[Dùng EncryptionKey giải mã lấy hai]          │
[Khóa riêng tư ECDH / ECDSA đưa vào RAM]      │
```

- **Bước 1 (Client -> Server):** Client gửi yêu cầu lấy `salt` của tài khoản `username` đó.
- **Bước 2 (Client):** Dùng mật khẩu người dùng vừa nhập cùng với `salt` nhận được để chạy thuật toán PBKDF2 nhằm tái tạo lại đúng `AuthKey` và `EncryptionKey` trên máy tính Client.
- **Bước 3 (Client -> Server):** Client gửi `username` và `AuthKey` lên Server.
- **Bước 4 (Server):** Server sẽ đối chiếu xem `AuthKey` này có khớp với hash đã lưu hay không. Nếu khớp:
  - Server tạo và trả về JWT Access Token để duy trì truy cập.
  - Server trả về gói khóa bí mật đang bị khóa của user (`encryptedPrivateKey`, `encryptedSigningPrivateKey` v.v.).
- **Bước 5 (Client):** Client dùng `EncryptionKey` giải mã gói khóa bí mật đó, khôi phục lại nguyên vẹn **Khóa riêng tư ECDH** và **Khóa riêng tư ECDSA** dạng thô (Cleartext Private Key) và lưu tạm trong bộ nhớ RAM của trình duyệt để sử dụng. Sau đó, nó lập tức xóa mật khẩu dạng chữ khỏi RAM để tăng tính bảo mật.

---

### LUỒNG 3: KẾT BẠN & HANDSHAKE SONG PHƯƠNG (TRAO ĐỔI KHÓA)
Để nhắn tin mã hóa 1-1, hai bên cần thiết lập một mật khẩu chung kín (Shared Secret).

```
   Client A                     Socket.io / Server                     Client B
      │                                 │                                 │
      ├── 1. Gửi request_public_key ───►│                                 │
      │◄─ 2. Trả về Khóa công khai B ───┤ (publicKey, signingPublicKey)   │
      │                                 │                                 │
[Dùng ECDH: Priv_A + Pub_B]             │                                 │
[= Mật khẩu chung Shared Secret]        │                                 │
```

- **Bước 1:** Khi A click chọn chat với B, socket của Client A bắn sự kiện `request_public_key` tới đối phương `username` lên Server.
- **Bước 2:** Server lấy từ DB và phản hồi lại sự kiện `response_public_key` chứa `publicKey` (ECDH) và `signingPublicKey` (ECDSA) của B cho A.
- **Bước 3:** Trình duyệt của A nhận lấy và thực hiện phép toán trao đổi khóa ECDH:
  - `Shared Secret (A-B) = deriveSharedSecret(myPrivateKey_A, publicKey_B)`
- **Bước 4:** Lưu `Shared Secret` này dưới dạng khóa đối xứng **AES-GCM** trong biến trạng thái `state.currentChat` trong bộ nhớ RAM trình duyệt. Trạng thái giao diện lập tức cập nhật: `🔒 Đã thiết lập kênh E2EE`.

---

### LUỒNG 4: GỬI - RELAY - NHẬN TIN NHẮN (MÃ HÓA ĐẦU CUỐI + KÝ SỐ)
Luồng chuyển tin nhắn thực tế qua mạng:

```
  Client A (Gửi)              Server (Trung chuyển)              Client B (Nhận)
      │                                 │                                 │
[ plainText ]                           │                                 │
[ Ký số: plainText + PrivDSA_A ]        │                                 │
[  -> signature ]                       │                                 │
[ Mã hóa AES: plainText + KeyShared ]   │                                 │
[  -> ciphertext + iv ]                 │                                 │
      │                                 │                                 │
      ├────── send_message ────────────►│                                 │
      │   (recipientId, ciphertext,     │                                 │
      │    iv, signature)               │ (Lưu Ciphertext vào DB)         │
      │                                 ├────── receive_message ─────────►│
      │                                 │    (senderId, ciphertext,       │
      │                                 │     iv, signature)              │
      │                                 │                                 │
                                                                   [Giải mã AES: ciphertext + iv]
                                                                   [ -> plainText ]
                                                                   [Xác thực chữ ký: plainText +]
                                                                   [ signature + PubDSA_A ]
                                                                   [ -> Hợp lệ: hiện tích xanh]
```

- **Bước 1 (Gửi - Client A):**
  - A gõ tin nhắn plaintext: `"Xin chào B"`.
  - Client A dùng khóa riêng tư ECDSA của mình ký lên chữ `"Xin chào B"`, nhận về chuỗi chữ ký số `signature`.
  - Client A dùng khóa đối xứng `Shared Secret` để mã hóa chuỗi chữ `"Xin chào B"` bằng thuật toán **AES-GCM**, tạo ra bản mã hóa `ciphertext` và mã phát sinh ngẫu nhiên `iv`.
  - Gửi dữ liệu qua Socket.io: `recipientId`, `encryptedContent` (ciphertext), `iv`, `signature`.
- **Bước 2 (Trực tuyến - Server):**
  - Server nhận gói tin qua socket `send_message`. Server kiểm tra quan hệ bạn bè giữa A và B trong DB MongoDB.
  - Server lưu bản ghi tin nhắn mới vào bảng `Message`. **Lưu ý:** Server lưu đúng dạng thô nhận được (các bản mã hóa và chữ ký), hoàn toàn không giải mã hoặc biết gì thêm.
  - Server tìm socket ID của B để phát sóng chuyển tiếp (Relay) gói tin qua sự kiện `receive_message`.
  - Server cũng đồng thời đồng bộ sự kiện `message_sent_sync` sang các tab/thiết bị khác của A nếu A đang đăng nhập trên nhiều nơi.
- **Bước 3 (Nhận - Client B):**
  - Trình duyệt B nhận qua sự kiện `receive_message`.
  - B dùng khóa đối xứng `Shared Secret` (đã được tạo thông qua phối hợp ECDH từ trước) để giải mã `ciphertext` với `iv` đã cho, nhận lại chuỗi plaintext gốc là `"Xin chào B"`.
  - B dùng Khóa công khai ECDSA của A (đã tải về từ trước) để xác thực chữ ký `signature` đính kèm dựa trên plaintext vừa giải mã.
  - Nếu thành công, tin nhắn được hiển thị lên màn hình chat kèm chỉ báo chữ ký hợp lệ (biểu tượng tích xanh hoặc trạng thái an toàn). Nếu bị sai chữ ký (do hacker can thiệp hay sửa đổi trên đường truyền), thông tin hiển thị sẽ báo động lỗi giải mã hoặc chữ ký giả mạo.

---

### LUỒNG 5: BẢO MẬT NHÓM CHAT (GROUP KEY DISTRIBUTION)
Trong nhóm nhiều người, việc trao đổi khóa 1-1 cho từng tin nhắn sẽ trở nên cực kỳ chậm và quá tải. Do đó hệ thống trang bị thuật toán **Group Key**:

```
                       [ Admin Nhóm Tạo Nhóm ]
                                  │
                       Sinh 1 khóa AES ngẫu nhiên
                             called GroupKey
                                  │
            ┌─────────────────────┴─────────────────────┐
            ▼                                           ▼
   [ Mã hóa đối xứng ]                        [ Phân phối Khóa ECDH ]
Mã hóa từng tin nhắn nhóm                  Mã hóa GroupKey cho từng thành viên
  bằng khóa GroupKey                       bằng Shared Secret ECDH riêng của họ.
            │                                           │
            ▼                                           ▼
[Gửi lên Server phát sóng]             [Lưu vào Database tại bảng Group.members]
```

- **Bước 1 (Tạo nhóm - Admin):**
  - Trình duyệt của người tạo nhóm tự tạo ngẫu nhiên một khóa đối xứng **AES-GCM** dùng chung cho cả nhóm gọi là **Group Key**.
  - Admin lấy khóa công khai ECDH của từng thành viên được thêm vào nhóm.
  - Thực hiện trao đổi ECDH để tạo khóa chung giữa: `Admin & Thành viên X`, `Admin & Thành viên Y`,...
  - Admin dùng khóa chung tương ứng đó để mã hóa **Group Key** riêng cho từng thành viên.
  - Gửi lên Server lưu vào CSDL thuộc tính `Group.members` dưới dạng:
    - Thành viên X: `encryptedGroupKey_X`, `keyIv_X`, `keyHolder_Admin`.
    - Thành viên Y: `encryptedGroupKey_Y`, `keyIv_Y`, `keyHolder_Admin`.
- **Bước 2 (Gia nhập chat nhóm - Thành viên):**
  - Khi thành viên X bấm mở phòng chat nhóm, Client X gửi request lên API Server `/api/groups/:groupId/my-key`.
  - Server trả về cặp chứa `encryptedGroupKey_X`, `keyIv_X` và khóa công khai ECDH của Admin tạo ra khóa này.
  - Client X thực hiện tính shared secret của mình với Admin, sau đó giải mã ra **Group Key** gốc của nhóm. Khóa này được cache trong bộ nhớ trình duyệt `state.groupKeys` để sử dụng liên tiếp sau đó mà không cần gọi lại API.
- **Bước 3 (Gửi & Nhận tin nhắn nhóm):**
  - Khi gửi: Thành viên trong nhóm dùng trực tiếp **Group Key** (đã giải mã) mã hóa nội dung tin nhắn của mình và gửi lên Server.
  - Server nhận và gửi phát sóng (Broadcast) bản mã hóa đó qua Socket.io phòng nhóm.
  - Khi nhận: Tất cả thành viên nhận tin nhắn đều sỡ hữu Group Key chung nên tự giải mã hiển thị tức thì.

---

## 5. BẢO MẬT BỔ SUNG TRÊN SERVER (REST API SECURITY)
Dù Server không thể can thiệp vào tin nhắn E2EE, nó vẫn đóng vai trò quan trọng trong việc giữ cho hệ thống an toàn trước các cuộc tấn công mạng:

- **CORS Restricted:** Chỉ cho phép Frontend được cấu hình trong `FRONTEND_URL` được quyền gửi yêu cầu HTTP và thiết lập kết nối Socket.
- **Helmet Security Headers:** Cấu hình Content Security Policy (CSP) chặt chẽ, vô hiệu hóa việc chạy inline script tự do, bảo vệ người dùng khỏi tấn công XSS (nhằm trộm khóa bí mật trong bộ nhớ RAM trình duyệt).
- **Phòng chống Brute-Force (Rate Limiting):**
  - Giới hạn login tối đa 5 lần/phút cho mỗi IP.
  - Giới hạn đăng ký mới tài khoản tối đa 3 lần/giờ chống spam tài khoản rác.
- **Quản lý Tokens (JWT):**
  - `Access Token` ngắn hạn (thường hết hạn sau vài phút) để gọi API, lưu tại memory của client.
  - `Refresh Token` dài hạn lưu tại **HttpOnly Cookie** (Client JS phía dưới không thể đọc được trực tiếp, chống bị hacker trộm token qua lỗ hổng XSS).

---

## 6. LỜI KHUYÊN PHÁT TRIỂN / HOẠT ĐỘNG THỰC TẾ
1. **Tuyệt đối không lưu Khóa bí mật giải mã dưới dạng thường (Cleartext) vào LocalStorage hay SessionStorage.** Việc giữ nó trên bộ nhớ RAM giúp hạn chế nguy cơ bị mã độc cài vào trình duyệt đánh cắp.
2. **Quản lý Recovery Key cẩn thận:** Do kiến trúc E2EE hoàn toàn không quản lý khóa bí mật ở Server, nếu người dùng quên mật khẩu và làm mất `Recovery Key`, tài khoản và toàn bộ lịch sử chat **sẽ vĩnh viễn không thể khôi phục**.
