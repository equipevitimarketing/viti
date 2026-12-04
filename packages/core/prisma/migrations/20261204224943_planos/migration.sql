-- CreateTable
CREATE TABLE `Plano` (
    `slug` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(191) NOT NULL,
    `precoCentavos` INTEGER NOT NULL DEFAULT 0,
    `producoesMes` INTEGER NOT NULL DEFAULT 0,
    `usuarios` INTEGER NOT NULL DEFAULT 0,
    `recursos` JSON NULL,
    `ativo` BOOLEAN NOT NULL DEFAULT true,
    `ordem` INTEGER NOT NULL DEFAULT 0,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`slug`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Planos iniciais (proposta do plano SaaS; o root ajusta na tela Planos).
INSERT INTO `Plano` (`slug`,`nome`,`precoCentavos`,`producoesMes`,`usuarios`,`recursos`,`ativo`,`ordem`) VALUES
 ('piloto','Piloto (interno)',0,0,0,'{"identidade":true,"video":true,"publicacao":true,"marcaAgencia":false}',true,0),
 ('essencial','Essencial',19700,8,2,'{"identidade":false,"video":false,"publicacao":false,"marcaAgencia":false}',true,1),
 ('profissional','Profissional',49700,30,5,'{"identidade":true,"video":true,"publicacao":true,"marcaAgencia":false}',true,2),
 ('agencia','Agência',149700,120,15,'{"identidade":true,"video":true,"publicacao":true,"marcaAgencia":true}',true,3);
