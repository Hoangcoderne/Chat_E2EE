# Entity Relationship Diagram (ERD) - SecureChat E2EE

Sơ đồ ERD biểu diễn 6 mô hình CSDL MongoDB (`User`, `Message`, `Group`, `GroupMessage`, `Friendship`, `RefreshToken`) và các mối quan hệ giữa chúng trong hệ thống **SecureChat E2EE**.

```mermaid
erDiagram
    USER ||--o{ MESSAGE : "sends (sender)"
    USER ||--o{ MESSAGE : "receives (recipient)"
    USER ||--o{ FRIENDSHIP : "requests (requester)"
    USER ||--o{ FRIENDSHIP : "receives (recipient)"
    USER ||--o{ REFRESH_TOKEN : "owns"
    USER ||--o{ GROUP : "creates (creator)"
    USER ||--o{ GROUP_MESSAGE : "sends (sender)"
    GROUP ||--o{ GROUP_MESSAGE : "contains"

    USER {
        ObjectId _id PK
        string username UK
        string salt
        string authKeyHash
        string publicKey
        string signingPublicKey
        string encryptedPrivateKey
        string iv
        string encryptedSigningPrivateKey
        string signingIv
        string recoveryKeyHash
        string encryptedPrivateKeyByRecovery
        string recoveryIv
        string encryptedSigningPrivateKeyByRecovery
        string recoverySigningIv
        Array notifications "NotificationSchema[]"
        Date createdAt
    }

    MESSAGE {
        ObjectId _id PK
        ObjectId sender FK
        ObjectId recipient FK
        string encryptedContent
        string iv
        string signature
        boolean read
        Array reactions "ReactionSchema[]"
        Object replyTo
        Date timestamp
    }

    FRIENDSHIP {
        ObjectId _id PK
        ObjectId requester FK
        ObjectId recipient FK
        string status "pending | accepted | blocked"
        Date createdAt
    }

    REFRESH_TOKEN {
        ObjectId _id PK
        ObjectId userId FK
        string tokenHash
        Date expiresAt
        boolean revoked
        Date createdAt
    }

    GROUP {
        ObjectId _id PK
        string name
        ObjectId creator FK
        Array admins "ObjectId[]"
        Array members "MemberSchema[{userId, encryptedGroupKey, keyIv, keyHolderId}]"
        Date createdAt
    }

    GROUP_MESSAGE {
        ObjectId _id PK
        ObjectId groupId FK
        ObjectId sender FK
        string type "message | system"
        string systemText
        string encryptedContent
        string iv
        string signature
        Array readBy "ObjectId[]"
        Array reactions "ReactionSchema[]"
        Object replyTo
        Date timestamp
    }
```

---

### Mô Tả Chi Tiết Mối Quan Hệ (Relationships)

1. **USER ── MESSAGE (1-N):**
   - Một người dùng có thể là người gửi (`sender`) hoặc người nhận (`recipient`) của nhiều tin nhắn cá nhân 1-1.

2. **USER ── FRIENDSHIP (1-N):**
   - Một người dùng có thể gửi nhiều lời mời kết bạn (`requester`) hoặc nhận lời mời kết bạn (`recipient`). Cặp `(requester, recipient)` là duy nhất (`unique index`).

3. **USER ── REFRESH_TOKEN (1-N):**
   - Một người dùng sở hữu nhiều phiên đăng nhập Refresh Token. Khi token hết hạn (`expiresAt`), MongoDB TTL index tự động làm sạch khỏi CSDL.

4. **USER ── GROUP (1-N & N-N):**
   - Người dùng có vai trò làm `creator` (người tạo nhóm) hoặc nằm trong danh sách `admins` và `members`.
   - Mỗi phần tử trong `members` chứa bản mã hóa Group Key cá nhân hóa (`encryptedGroupKey`, `keyIv`) và `keyHolderId` (Admin cấp khóa).

5. **GROUP ── GROUP_MESSAGE (1-N):**
   - Một nhóm chứa nhiều tin nhắn nhóm (`GroupMessage`). Tin nhắn có thể là tin mã hóa E2EE (`type='message'`) hoặc thông báo hệ thống (`type='system'`).
