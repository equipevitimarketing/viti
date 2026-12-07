-- AlterTable
ALTER TABLE `Producao` ADD COLUMN `videoModo` VARCHAR(191) NULL,
    ADD COLUMN `fonte` JSON NULL;

-- AlterTable
ALTER TABLE `ConfigIA` ADD COLUMN `heygenAvatarId` VARCHAR(191) NULL,
    ADD COLUMN `heygenAvatarNome` VARCHAR(191) NULL,
    ADD COLUMN `heygenVozId` VARCHAR(191) NULL,
    ADD COLUMN `heygenVozNome` VARCHAR(191) NULL;
