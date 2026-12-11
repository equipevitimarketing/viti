-- CreateTable
CREATE TABLE `RetratoSite` (
    `id` VARCHAR(191) NOT NULL,
    `empresaId` VARCHAR(191) NOT NULL,
    `dominio` VARCHAR(191) NOT NULL,
    `dados` JSON NOT NULL,
    `paginas` INTEGER NOT NULL,
    `geradoPor` VARCHAR(191) NULL,
    `geradoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `RetratoSite_empresaId_geradoEm_idx`(`empresaId`, `geradoEm`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
