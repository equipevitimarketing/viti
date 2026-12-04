-- CreateTable
CREATE TABLE `Producao` (
    `id` VARCHAR(191) NOT NULL,
    `titulo` VARCHAR(191) NOT NULL DEFAULT '',
    `tema` TEXT NOT NULL,
    `publico` TEXT NOT NULL,
    `cta` TEXT NOT NULL,
    `material` TEXT NOT NULL,
    `formatos` JSON NOT NULL,
    `estrategia` JSON NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'gerando',
    `empresaId` VARCHAR(191) NOT NULL,
    `criadoPorId` VARCHAR(191) NOT NULL,
    `agendadaPara` DATETIME(3) NULL,
    `respostaEmAudio` BOOLEAN NOT NULL DEFAULT false,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Producao_empresaId_criadoEm_idx`(`empresaId`, `criadoEm`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Peca` (
    `id` VARCHAR(191) NOT NULL,
    `producaoId` VARCHAR(191) NOT NULL,
    `tipo` VARCHAR(191) NOT NULL,
    `rede` VARCHAR(191) NULL,
    `versao` INTEGER NOT NULL DEFAULT 1,
    `status` VARCHAR(191) NOT NULL DEFAULT 'na_fila',
    `conteudo` JSON NULL,
    `pedidoAjuste` TEXT NULL,
    `erro` TEXT NULL,
    `atualizadoEm` DATETIME(3) NOT NULL,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Peca_producaoId_tipo_rede_idx`(`producaoId`, `tipo`, `rede`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Peca` ADD CONSTRAINT `Peca_producaoId_fkey` FOREIGN KEY (`producaoId`) REFERENCES `Producao`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
