-- AlterTable
ALTER TABLE `Producao` ADD COLUMN `instrucoes` TEXT NULL;

-- CreateTable
CREATE TABLE `AnexoProducao` (
    `id` VARCHAR(191) NOT NULL,
    `producaoId` VARCHAR(191) NOT NULL,
    `papel` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(191) NOT NULL,
    `mime` VARCHAR(191) NOT NULL DEFAULT 'text/plain',
    `tamanho` INTEGER NOT NULL DEFAULT 0,
    `caminho` VARCHAR(191) NULL,
    `texto` MEDIUMTEXT NULL,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AnexoProducao_producaoId_idx`(`producaoId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ConfigIA` (
    `empresaId` VARCHAR(191) NOT NULL,
    `modeloTexto` VARCHAR(191) NULL,
    `modeloMarca` VARCHAR(191) NULL,
    `modeloVideo` VARCHAR(191) NULL,
    `atualizadoEm` DATETIME(3) NOT NULL,

    PRIMARY KEY (`empresaId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
