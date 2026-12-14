// scripts/ensure-indexes.js
// Bảo đảm mọi index khai báo trong schema đã tồn tại trên DB, rồi báo cáo chênh lệch.
//
//   npm run db:indexes
//
// - Dùng createIndexes(): CHỈ tạo index còn thiếu, không bao giờ xoá.
// - KHÔNG dùng syncIndexes() vì nó tự drop index không có trong schema.
// - diffIndexes() chỉ để báo cáo: index thừa (toDrop) cần người quyết định thủ công.

require('dotenv').config();
const mongoose = require('mongoose');

const models = [
    require('../src/models/User'),
    require('../src/models/Friendship'),
    require('../src/models/Message'),
    require('../src/models/Group'),
    require('../src/models/GroupMessage'),
    require('../src/models/RefreshToken'),
];

async function main() {
    if (!process.env.MONGO_URI) throw new Error('Thiếu MONGO_URI trong .env');

    // autoIndex: false để toàn bộ việc tạo index diễn ra tường minh bên dưới
    await mongoose.connect(process.env.MONGO_URI, { autoIndex: false });
    console.log(`DB: ${mongoose.connection.name}\n`);

    let hasProblem = false;

    for (const Model of models) {
        const name = Model.modelName;
        try {
            await Model.createCollection().catch(() => {}); // đã tồn tại → bỏ qua
            await Model.createIndexes();
            const diff     = await Model.diffIndexes();
            const existing = await Model.collection.indexes();

            console.log(`[${name}] (${Model.collection.collectionName})`);
            existing.forEach(ix => console.log(`   ✓ ${ix.name.padEnd(40)} ${JSON.stringify(ix.key)}`));
            if (diff.toCreate.length) {
                hasProblem = true;
                console.log(`   ✗ Vẫn còn thiếu: ${JSON.stringify(diff.toCreate)}`);
            }
            if (diff.toDrop.length) {
                console.log(`   ! Có trên DB nhưng không có trong schema (không tự xoá): ${diff.toDrop.join(', ')}`);
            }
            console.log();
        } catch (err) {
            hasProblem = true;
            console.error(`[${name}] LỖI: ${err.message}\n`);
        }
    }

    await mongoose.disconnect();
    process.exit(hasProblem ? 1 : 0);
}

main().catch(async err => {
    console.error(err);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
});
