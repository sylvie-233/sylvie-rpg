# @sylvie/rpg-save

可复用存档模块：槽位、序列化、校验、摘要、缩略图与校验和。

- `SaveStorage`：平台读写契约（Electron IPC / localStorage / 内存）
- `SaveService`：槽位管理、读写、摘要列表
- `saveChecksum`：FNV-1a 校验和，读取时校验损坏/篡改
- `SaveSummary.thumbnail`：可选的场景缩略图 data URL
- 旧存档没有校验和时仍兼容读取
- `createEncryptedSaveStorage`：在任意 `SaveStorage` 外层加解密
- `createHttpSaveStorage`：REST 云存档后端适配
