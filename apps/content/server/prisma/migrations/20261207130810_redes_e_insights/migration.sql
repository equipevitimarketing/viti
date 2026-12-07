-- AlterTable
ALTER TABLE `AnexoProducao` ADD COLUMN `pecaId` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `RedeConta` (
    `id` VARCHAR(191) NOT NULL,
    `empresaId` VARCHAR(191) NOT NULL,
    `rede` VARCHAR(191) NOT NULL,
    `ativa` BOOLEAN NOT NULL DEFAULT true,
    `perfil` VARCHAR(191) NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'nao_conectada',
    `dados` JSON NULL,
    `tokenCifrado` TEXT NULL,
    `expiraEm` DATETIME(3) NULL,
    `conectadoEm` DATETIME(3) NULL,
    `atualizadoEm` DATETIME(3) NOT NULL,

    UNIQUE INDEX `RedeConta_empresaId_rede_key`(`empresaId`, `rede`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `AnexoProducao_pecaId_idx` ON `AnexoProducao`(`pecaId`);
