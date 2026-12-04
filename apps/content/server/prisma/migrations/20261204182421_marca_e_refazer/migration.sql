-- AlterTable
ALTER TABLE `Peca` ADD COLUMN `ajustes` JSON NULL,
    ADD COLUMN `refazer` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `MaterialMarca` (
    `id` VARCHAR(191) NOT NULL,
    `empresaId` VARCHAR(191) NOT NULL,
    `papel` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(191) NOT NULL,
    `mime` VARCHAR(191) NOT NULL DEFAULT 'text/plain',
    `tamanho` INTEGER NOT NULL DEFAULT 0,
    `caminho` VARCHAR(191) NULL,
    `texto` MEDIUMTEXT NULL,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `MaterialMarca_empresaId_idx`(`empresaId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `GuiaMarca` (
    `empresaId` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'aprendendo',
    `guia` JSON NULL,
    `erro` TEXT NULL,
    `atualizadoEm` DATETIME(3) NOT NULL,

    PRIMARY KEY (`empresaId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
