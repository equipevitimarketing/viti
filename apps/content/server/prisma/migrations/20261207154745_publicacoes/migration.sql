-- CreateTable
CREATE TABLE `Publicacao` (
    `id` VARCHAR(191) NOT NULL,
    `producaoId` VARCHAR(191) NOT NULL,
    `pecaId` VARCHAR(191) NOT NULL,
    `rede` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL,
    `externoId` VARCHAR(191) NULL,
    `link` TEXT NULL,
    `erro` TEXT NULL,
    `imagens` JSON NULL,
    `usuarioId` VARCHAR(191) NOT NULL,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `atualizadoEm` DATETIME(3) NOT NULL,

    INDEX `Publicacao_producaoId_idx`(`producaoId`),
    INDEX `Publicacao_pecaId_rede_idx`(`pecaId`, `rede`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
