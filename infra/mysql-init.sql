-- Roda só na primeira subida do MySQL. Um banco por sistema, mesmo usuário de aplicação.
CREATE DATABASE IF NOT EXISTS viti_core CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS viti_content CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS viti_adm CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
GRANT ALL PRIVILEGES ON viti_core.* TO 'viti'@'%';
GRANT ALL PRIVILEGES ON viti_content.* TO 'viti'@'%';
GRANT ALL PRIVILEGES ON viti_adm.* TO 'viti'@'%';
FLUSH PRIVILEGES;
