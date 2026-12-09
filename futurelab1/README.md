# Futurelab — Sistema de Avaliação Docente

Projeto desenvolvido com Node.js, Express, Sequelize, SQLite e Handlebars.

## Requisitos

- Node.js 20 ou superior
- npm

## Como executar

1. Abra o terminal na pasta `futurelab1`.
2. Instale as dependências:

   ```bash
   npm install
   ```

3. Inicie o sistema:

   ```bash
   npm start
   ```

4. Acesse `http://localhost:3000`.

Na primeira inicialização, o Sequelize cria as tabelas ausentes no SQLite e cria uma conta inicial de gestor caso o e-mail ainda não exista.

## Primeiro acesso

- **E-mail:** `admin@futurelab.local`
- **Senha:** `Futurelab@123`
- **Perfil:** Gestor

Altere a senha depois de entrar, editando o usuário gestor na opção **Usuários**. Essa credencial inicial é destinada apenas à execução local/demonstração; não a utilize em produção.

Os usuários que já existiam no arquivo `bd.sqlite` continuam cadastrados, mas não possuem senha inicial. O gestor inicial pode editar cada usuário e definir uma senha nova. Novos usuários já são cadastrados com senha criptografada.

## Funcionalidades

### Usuários
- Cadastrar, listar, editar e excluir usuários.
- Perfis: discente, docente e gestor.
- Senhas armazenadas com hash bcryptjs.

### Perguntas
- Cadastrar, listar, editar e excluir perguntas.
- Uma pergunta vinculada a avaliações não pode ser excluída para preservar o histórico.

### Notificações
- Gestor pode cadastrar, listar, editar e excluir notificações.
- Cada aviso pode ser direcionado a todos os usuários ou a um perfil (discente, docente ou gestor).
- Usuários autenticados visualizam apenas avisos destinados a todos ou ao próprio perfil.

### Dashboard
- Painel do gestor com totais de usuários, perguntas, avaliações e notificações.
- Exibe a média geral das notas e as cinco notificações mais recentes.
- Docentes e discentes possuem painéis próprios com acesso às funcionalidades permitidas para cada perfil.

### Avaliações
- Discente avalia docentes respondendo às perguntas cadastradas.
- Gestor pode cadastrar, listar, editar e excluir avaliações.
- Docente consulta apenas as avaliações vinculadas ao seu próprio usuário.

### Autenticação e autorização
- Login por e-mail e senha.
- Sessões com express-session.
- Controle de acesso por perfil.
- Logout que encerra a sessão.

## Banco de dados

O banco local fica no arquivo `bd.sqlite`. Na inicialização, Sequelize executa `sync()` para criar tabelas ausentes. Se você alterar manualmente a estrutura dos models depois de o banco já existir, faça uma migração controlada ou recrie o banco somente se puder perder os dados.

## Observação

A configuração padrão de sessão utiliza o armazenamento em memória do Express, adequado para projeto escolar e desenvolvimento local. Para implantação pública, configure `SESSION_SECRET`, `ADMIN_EMAIL` e `ADMIN_PASSWORD` por variáveis de ambiente e utilize um armazenamento de sessão persistente.
