const express = require('express');
const exphbs = require('express-handlebars');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const methodOverride = require('method-override');
const { Op } = require('sequelize');

const app = express();
const sequelize = require('./config/bd');
const Usuario = require('./models/inserirUsuario.model');
const Pergunta = require('./models/Pergunta');
const Avaliacao = require('./models/Avaliacao');
const Notificacao = require('./models/Notificacao');
require('./models/relacionamentos');

const PORT = process.env.PORT || 3000;

app.engine('handlebars', exphbs.engine({
    defaultLayout: false,
    helpers: {
        eq: (a, b) => String(a) === String(b)
    }
}));
app.set('view engine', 'handlebars');
app.set('views', './views');

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(methodOverride('_method'));
app.use(express.static('public'));

app.use(session({
    name: 'futurelab.sid',
    secret: process.env.SESSION_SECRET || 'futurelab-desenvolvimento-altere-em-producao',
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 1000 * 60 * 60 * 4
    }
}));

// Disponibiliza os dados do usuário logado para os templates.
app.use((req, res, next) => {
    res.locals.usuarioLogado = req.session.usuario || null;
    next();
});

function exigirLogin(req, res, next) {
    if (!req.session.usuario) return res.redirect('/login');
    next();
}

function exigirPerfil(...perfis) {
    return (req, res, next) => {
        if (!req.session.usuario) return res.redirect('/login');
        if (!perfis.includes(req.session.usuario.tipo)) {
            return res.status(403).send('Acesso não autorizado para este perfil.');
        }
        next();
    };
}

function erroServidor(res, mensagem, erro) {
    console.error(mensagem, erro);
    return res.status(500).send(mensagem);
}

// Página inicial.
app.get('/', (req, res) => {
    if (!req.session.usuario) return res.redirect('/login');
    const destinos = { gestor: '/gestor', docente: '/docente', discente: '/discente' };
    return res.redirect(destinos[req.session.usuario.tipo] || '/login');
});

app.get('/dashboard', exigirLogin, (req, res) => res.redirect('/'));

// LOGIN: somente usuários cadastrados no banco conseguem entrar.
app.get('/login', (req, res) => {
    if (req.session.usuario) return res.redirect('/');
    res.render('login');
});

app.post('/login', async (req, res) => {
    const email = String(req.body.usuario || req.body.email || '').trim().toLowerCase();
    const senha = String(req.body.senha || '');

    try {
        const usuario = await Usuario.findOne({ where: { email } });
        if (!usuario || !usuario.senha) {
            return res.status(401).render('login', { erro: 'E-mail ou senha incorretos.' });
        }

        const senhaValida = await bcrypt.compare(senha, usuario.senha);
        if (!senhaValida) {
            return res.status(401).render('login', { erro: 'E-mail ou senha incorretos.' });
        }

        req.session.regenerate((erro) => {
            if (erro) return erroServidor(res, 'Não foi possível iniciar a sessão.', erro);

            req.session.usuario = {
                id: usuario.id,
                nome: usuario.nome,
                email: usuario.email,
                tipo: usuario.tipo
            };

            req.session.save((erroSalvar) => {
                if (erroSalvar) return erroServidor(res, 'Não foi possível salvar a sessão.', erroSalvar);
                res.redirect('/');
            });
        });
    } catch (erro) {
        erroServidor(res, 'Erro ao realizar login.', erro);
    }
});

app.get('/logout', (req, res) => {
    if (!req.session) return res.redirect('/login');
    req.session.destroy((erro) => {
        if (erro) return erroServidor(res, 'Erro ao encerrar a sessão.', erro);
        res.clearCookie('futurelab.sid');
        res.redirect('/login');
    });
});

// A partir daqui, todas as páginas exigem autenticação.
app.use(exigirLogin);
app.use((req, res, next) => {
    const tipo = req.session.usuario.tipo;
    const caminho = req.path;

    if (tipo === 'gestor') return next();

    // Todos os perfis autenticados podem consultar suas notificações.
    if (caminho === '/notificacoes' || caminho.startsWith('/notificacoes/')) return next();

    const acessoDocente = caminho === '/docente' || caminho.startsWith('/docente/');
    const acessoDiscente = caminho === '/discente' || caminho.startsWith('/perfilDocente/') || caminho.startsWith('/avaliarDocente/');

    if (tipo === 'docente' && acessoDocente) return next();
    if (tipo === 'discente' && acessoDiscente) return next();

    return res.status(403).send('Acesso não autorizado para este perfil.');
});

// PAINÉIS / DASHBOARD
app.get('/gestor', exigirPerfil('gestor'), async (req, res) => {
    try {
        const [totalUsuarios, totalPerguntas, totalAvaliacoes, totalNotificacoes, mediaAvaliacoes, notificacoesRecentes] = await Promise.all([
            Usuario.count(),
            Pergunta.count(),
            Avaliacao.count(),
            Notificacao.count(),
            Avaliacao.aggregate('nota', 'avg'),
            Notificacao.findAll({ order: [['createdAt', 'DESC']], limit: 5 })
        ]);
        res.render('gestor', {
            totalUsuarios, totalPerguntas, totalAvaliacoes, totalNotificacoes,
            mediaAvaliacoes: mediaAvaliacoes ? Number(mediaAvaliacoes).toFixed(1) : '—',
            notificacoesRecentes: notificacoesRecentes.map(item => item.toJSON()),
            usuarioLogado: req.session.usuario
        });
    } catch (erro) {
        erroServidor(res, 'Erro ao carregar o painel do gestor.', erro);
    }
});

app.get('/docente', exigirPerfil('docente'), (req, res) => {
    res.render('docente', { usuarioLogado: req.session.usuario });
});

app.get('/discente', exigirPerfil('discente'), async (req, res) => {
    try {
        const docentes = await Usuario.findAll({ where: { tipo: 'docente' }, order: [['nome', 'ASC']] });
        res.render('discente', { docentes: docentes.map(item => item.toJSON()), usuarioLogado: req.session.usuario });
    } catch (erro) {
        erroServidor(res, 'Erro ao carregar os docentes.', erro);
    }
});

// NOTIFICAÇÕES: leitura para todos os perfis; gerenciamento exclusivo do gestor.
app.get('/notificacoes', async (req, res) => {
    try {
        const notificacoes = await Notificacao.findAll({
            where: { destinatario: { [Op.in]: ['todos', req.session.usuario.tipo] } },
            order: [['createdAt', 'DESC']]
        });
        res.render('notificacoes', {
            notificacoes: notificacoes.map(item => item.toJSON()),
            podeGerenciar: req.session.usuario.tipo === 'gestor',
            origem: req.session.usuario.tipo
        });
    } catch (erro) {
        erroServidor(res, 'Erro ao carregar notificações.', erro);
    }
});

app.get('/gestor/notificacoes', exigirPerfil('gestor'), async (req, res) => {
    try {
        const notificacoes = await Notificacao.findAll({ order: [['createdAt', 'DESC']] });
        res.render('notificacoes', {
            notificacoes: notificacoes.map(item => item.toJSON()),
            podeGerenciar: true,
            origem: 'gestor'
        });
    } catch (erro) {
        erroServidor(res, 'Erro ao listar notificações.', erro);
    }
});

app.get('/gestor/notificacoes/nova', exigirPerfil('gestor'), (req, res) => {
    res.render('inserirNotificacao');
});

app.post('/gestor/notificacoes', exigirPerfil('gestor'), async (req, res) => {
    try {
        const titulo = String(req.body.titulo || '').trim();
        const mensagem = String(req.body.mensagem || '').trim();
        const destinatario = String(req.body.destinatario || 'todos');
        if (titulo.length < 3 || titulo.length > 120 || mensagem.length < 3 || mensagem.length > 3000) {
            return res.status(400).send('Informe título (3 a 120 caracteres) e mensagem (3 a 3000 caracteres).');
        }
        if (!['todos', 'discente', 'docente', 'gestor'].includes(destinatario)) {
            return res.status(400).send('Destinatário inválido.');
        }
        await Notificacao.create({ titulo, mensagem, destinatario });
        res.redirect('/gestor/notificacoes');
    } catch (erro) {
        erroServidor(res, 'Erro ao cadastrar notificação.', erro);
    }
});

app.get('/gestor/notificacoes/:id/editar', exigirPerfil('gestor'), async (req, res) => {
    try {
        const notificacao = await Notificacao.findByPk(req.params.id);
        if (!notificacao) return res.status(404).send('Notificação não encontrada.');
        res.render('editarNotificacao', { notificacao: notificacao.toJSON() });
    } catch (erro) {
        erroServidor(res, 'Erro ao abrir notificação.', erro);
    }
});

app.put('/gestor/notificacoes/:id', exigirPerfil('gestor'), async (req, res) => {
    try {
        const notificacao = await Notificacao.findByPk(req.params.id);
        if (!notificacao) return res.status(404).send('Notificação não encontrada.');
        const titulo = String(req.body.titulo || '').trim();
        const mensagem = String(req.body.mensagem || '').trim();
        const destinatario = String(req.body.destinatario || 'todos');
        if (titulo.length < 3 || titulo.length > 120 || mensagem.length < 3 || mensagem.length > 3000) {
            return res.status(400).send('Informe título (3 a 120 caracteres) e mensagem (3 a 3000 caracteres).');
        }
        if (!['todos', 'discente', 'docente', 'gestor'].includes(destinatario)) {
            return res.status(400).send('Destinatário inválido.');
        }
        await notificacao.update({ titulo, mensagem, destinatario });
        res.redirect('/gestor/notificacoes');
    } catch (erro) {
        erroServidor(res, 'Erro ao atualizar notificação.', erro);
    }
});

app.delete('/gestor/notificacoes/:id', exigirPerfil('gestor'), async (req, res) => {
    try {
        const notificacao = await Notificacao.findByPk(req.params.id);
        if (!notificacao) return res.status(404).send('Notificação não encontrada.');
        await notificacao.destroy();
        res.redirect('/gestor/notificacoes');
    } catch (erro) {
        erroServidor(res, 'Erro ao excluir notificação.', erro);
    }
});

// CRUD DE USUÁRIOS (gestor)
app.get('/inserirUsuario', exigirPerfil('gestor'), (req, res) => res.render('inserirUsuario'));

app.post('/inserirUsuario', exigirPerfil('gestor'), async (req, res) => {
    const { nome, email, idade, tipo, telefone, disciplina, formacao, senha } = req.body;
    try {
        if (!nome || !email || !tipo || !senha || senha.length < 6) {
            return res.status(400).send('Preencha nome, e-mail, tipo e senha (mínimo de 6 caracteres).');
        }
        if (!['discente', 'docente', 'gestor'].includes(tipo)) {
            return res.status(400).send('Tipo de usuário inválido.');
        }
        const emailNormalizado = email.trim().toLowerCase();
        const existente = await Usuario.findOne({ where: { email: emailNormalizado } });
        if (existente) return res.status(409).send('Já existe um usuário cadastrado com esse e-mail.');

        await Usuario.create({
            nome: nome.trim(), email: emailNormalizado,
            idade: idade || null, tipo, telefone: telefone || null,
            disciplina: disciplina || null, formacao: formacao || null,
            senha: await bcrypt.hash(senha, 10)
        });
        res.redirect('/usuarios');
    } catch (erro) {
        erroServidor(res, 'Erro ao cadastrar usuário.', erro);
    }
});

app.get('/usuarios', exigirPerfil('gestor'), async (req, res) => {
    try {
        const usuarios = await Usuario.findAll({ order: [['id', 'ASC']] });
        res.render('usuarios', { usuarios: usuarios.map(item => item.toJSON()) });
    } catch (erro) {
        erroServidor(res, 'Erro ao buscar usuários.', erro);
    }
});

app.get('/editarUsuario/:id', exigirPerfil('gestor'), async (req, res) => {
    try {
        const usuario = await Usuario.findByPk(req.params.id);
        if (!usuario) return res.status(404).send('Usuário não encontrado.');
        res.render('editarUsuario', { usuario: usuario.toJSON() });
    } catch (erro) {
        erroServidor(res, 'Erro ao carregar usuário.', erro);
    }
});

app.put('/editarUsuario/:id', exigirPerfil('gestor'), async (req, res) => {
    try {
        const usuario = await Usuario.findByPk(req.params.id);
        if (!usuario) return res.status(404).send('Usuário não encontrado.');

        const { nome, email, idade, tipo, telefone, disciplina, formacao, senha } = req.body;
        if (!nome || !email || !['discente', 'docente', 'gestor'].includes(tipo)) {
            return res.status(400).send('Confira os dados informados.');
        }
        if (Number(usuario.id) === Number(req.session.usuario.id) && tipo !== 'gestor') {
            return res.status(400).send('Você não pode remover seu próprio perfil de gestor.');
        }

        const emailNormalizado = email.trim().toLowerCase();
        const emailEmUso = await Usuario.findOne({ where: { email: emailNormalizado } });
        if (emailEmUso && emailEmUso.id !== usuario.id) {
            return res.status(409).send('Este e-mail já está sendo utilizado.');
        }

        const dados = { nome: nome.trim(), email: emailNormalizado, idade: idade || null, tipo,
            telefone: telefone || null, disciplina: disciplina || null, formacao: formacao || null };
        if (senha && senha.trim()) {
            if (senha.length < 6) return res.status(400).send('A senha deve ter pelo menos 6 caracteres.');
            dados.senha = await bcrypt.hash(senha, 10);
        }
        await usuario.update(dados);
        res.redirect('/usuarios');
    } catch (erro) {
        erroServidor(res, 'Erro ao atualizar usuário.', erro);
    }
});

app.delete('/deletarUsuario/:id', exigirPerfil('gestor'), async (req, res) => {
    try {
        const usuario = await Usuario.findByPk(req.params.id);
        if (!usuario) return res.status(404).send('Usuário não encontrado.');
        if (Number(usuario.id) === Number(req.session.usuario.id)) {
            return res.status(400).send('Você não pode excluir a própria conta enquanto estiver conectado.');
        }
        if (usuario.tipo === 'gestor' && await Usuario.count({ where: { tipo: 'gestor' } }) <= 1) {
            return res.status(400).send('O sistema precisa manter pelo menos um gestor.');
        }
        await usuario.destroy();
        res.redirect('/usuarios');
    } catch (erro) {
        erroServidor(res, 'Erro ao excluir usuário. Verifique se existem avaliações vinculadas.', erro);
    }
});

// CRUD DE PERGUNTAS (gestor) + consulta pelo docente.
app.get('/inserirPergunta', exigirPerfil('gestor'), (req, res) => res.render('inserirPergunta'));

app.post('/inserirPergunta', exigirPerfil('gestor'), async (req, res) => {
    try {
        const pergunta = String(req.body.pergunta || '').trim();
        if (!pergunta) return res.status(400).send('O texto da pergunta é obrigatório.');
        await Pergunta.create({ pergunta });
        res.redirect('/gestor/perguntas');
    } catch (erro) {
        erroServidor(res, 'Erro ao cadastrar pergunta.', erro);
    }
});

app.get('/docente/perguntas', exigirPerfil('docente'), async (req, res) => {
    try {
        const perguntas = await Pergunta.findAll({ order: [['id', 'ASC']] });
        res.render('perguntas', { perguntas: perguntas.map(item => item.toJSON()), origem: 'docente' });
    } catch (erro) {
        erroServidor(res, 'Erro ao buscar perguntas.', erro);
    }
});

app.get('/gestor/perguntas', exigirPerfil('gestor'), async (req, res) => {
    try {
        const perguntas = await Pergunta.findAll({ order: [['id', 'ASC']] });
        res.render('perguntas', { perguntas: perguntas.map(item => item.toJSON()), origem: 'gestor' });
    } catch (erro) {
        erroServidor(res, 'Erro ao buscar perguntas.', erro);
    }
});

app.get('/editarPergunta/:id', exigirPerfil('gestor'), async (req, res) => {
    try {
        const pergunta = await Pergunta.findByPk(req.params.id);
        if (!pergunta) return res.status(404).send('Pergunta não encontrada.');
        res.render('editarPergunta', { pergunta: pergunta.toJSON() });
    } catch (erro) {
        erroServidor(res, 'Erro ao carregar pergunta.', erro);
    }
});

app.put('/editarPergunta/:id', exigirPerfil('gestor'), async (req, res) => {
    try {
        const pergunta = await Pergunta.findByPk(req.params.id);
        if (!pergunta) return res.status(404).send('Pergunta não encontrada.');
        const texto = String(req.body.pergunta || '').trim();
        if (!texto) return res.status(400).send('O texto da pergunta é obrigatório.');
        await pergunta.update({ pergunta: texto });
        res.redirect('/gestor/perguntas');
    } catch (erro) {
        erroServidor(res, 'Erro ao atualizar pergunta.', erro);
    }
});

app.delete('/deletarPergunta/:id', exigirPerfil('gestor'), async (req, res) => {
    try {
        const pergunta = await Pergunta.findByPk(req.params.id);
        if (!pergunta) return res.status(404).send('Pergunta não encontrada.');
        if (await Avaliacao.count({ where: { perguntaId: pergunta.id } }) > 0) {
            return res.status(409).send('Não é possível excluir uma pergunta que já possui avaliações vinculadas.');
        }
        await pergunta.destroy();
        res.redirect('/gestor/perguntas');
    } catch (erro) {
        erroServidor(res, 'Erro ao excluir pergunta.', erro);
    }
});

// PERFIL E AVALIAÇÃO DE DOCENTE (discente).
app.get('/perfilDocente/:id', exigirPerfil('discente'), async (req, res) => {
    try {
        const docente = await Usuario.findOne({ where: { id: req.params.id, tipo: 'docente' } });
        if (!docente) return res.status(404).send('Docente não encontrado.');
        res.render('perfilDocente', { docente: docente.toJSON() });
    } catch (erro) {
        erroServidor(res, 'Erro ao carregar perfil.', erro);
    }
});

app.get('/avaliarDocente/:id', exigirPerfil('discente'), async (req, res) => {
    try {
        const docente = await Usuario.findOne({ where: { id: req.params.id, tipo: 'docente' } });
        if (!docente) return res.status(404).send('Docente não encontrado.');
        const perguntas = await Pergunta.findAll({ order: [['id', 'ASC']] });
        if (!perguntas.length) return res.status(400).send('Ainda não existem perguntas cadastradas.');
        res.render('avaliarDocente', { docente: docente.toJSON(), perguntas: perguntas.map(item => item.toJSON()) });
    } catch (erro) {
        erroServidor(res, 'Erro ao carregar formulário de avaliação.', erro);
    }
});

app.post('/avaliarDocente/:id', exigirPerfil('discente'), async (req, res) => {
    const transacao = await sequelize.transaction();
    try {
        const docente = await Usuario.findOne({ where: { id: req.params.id, tipo: 'docente' } });
        if (!docente) {
            await transacao.rollback();
            return res.status(404).send('Docente não encontrado.');
        }
        const perguntas = await Pergunta.findAll({ transaction: transacao });
        if (!perguntas.length) {
            await transacao.rollback();
            return res.status(400).send('Não existem perguntas cadastradas.');
        }
        const comentario = String(req.body.comentario || '').trim();
        const registros = [];
        for (const pergunta of perguntas) {
            const nota = Number(req.body[`nota_${pergunta.id}`]);
            if (!Number.isInteger(nota) || nota < 1 || nota > 5) {
                await transacao.rollback();
                return res.status(400).send('Informe uma nota de 1 a 5 para todas as perguntas.');
            }
            registros.push({ nota, comentario, discenteId: req.session.usuario.id, docenteId: docente.id, perguntaId: pergunta.id });
        }
        await Avaliacao.bulkCreate(registros, { transaction: transacao });
        await transacao.commit();
        res.redirect('/discente');
    } catch (erro) {
        if (!transacao.finished) await transacao.rollback();
        erroServidor(res, 'Erro ao salvar avaliação.', erro);
    }
});

// CRUD DE AVALIAÇÕES: criação administrativa, leitura, edição e exclusão.
app.get('/inserirAvaliacao', exigirPerfil('gestor'), async (req, res) => {
    try {
        const [discentes, docentes, perguntas] = await Promise.all([
            Usuario.findAll({ where: { tipo: 'discente' }, order: [['nome', 'ASC']] }),
            Usuario.findAll({ where: { tipo: 'docente' }, order: [['nome', 'ASC']] }),
            Pergunta.findAll({ order: [['id', 'ASC']] })
        ]);
        res.render('inserirAvaliacao', {
            discentes: discentes.map(item => item.toJSON()),
            docentes: docentes.map(item => item.toJSON()),
            perguntas: perguntas.map(item => item.toJSON())
        });
    } catch (erro) {
        erroServidor(res, 'Erro ao abrir cadastro de avaliação.', erro);
    }
});

app.post('/inserirAvaliacao', exigirPerfil('gestor'), async (req, res) => {
    try {
        const nota = Number(req.body.nota);
        const discente = await Usuario.findOne({ where: { id: req.body.discenteId, tipo: 'discente' } });
        const docente = await Usuario.findOne({ where: { id: req.body.docenteId, tipo: 'docente' } });
        const pergunta = await Pergunta.findByPk(req.body.perguntaId);
        if (!discente || !docente || !pergunta || !Number.isInteger(nota) || nota < 1 || nota > 5) {
            return res.status(400).send('Confira discente, docente, pergunta e nota (1 a 5).');
        }
        await Avaliacao.create({ nota, comentario: req.body.comentario || null,
            discenteId: discente.id, docenteId: docente.id, perguntaId: pergunta.id });
        res.redirect('/gestor/avaliacoes');
    } catch (erro) {
        erroServidor(res, 'Erro ao cadastrar avaliação.', erro);
    }
});

async function listarAvaliacoes(res, origem, filtro = {}) {
    const avaliacoes = await Avaliacao.findAll({
        where: filtro,
        include: [
            { model: Usuario, as: 'discente', attributes: ['id', 'nome'] },
            { model: Usuario, as: 'docente', attributes: ['id', 'nome'] },
            { model: Pergunta, as: 'pergunta', attributes: ['id', 'pergunta'] }
        ],
        order: [['id', 'DESC']]
    });
    return res.render('avaliacoes', { avaliacoes: avaliacoes.map(item => item.toJSON()), origem });
}

app.get('/docente/avaliacoes', exigirPerfil('docente'), async (req, res) => {
    try {
        await listarAvaliacoes(res, 'docente', { docenteId: req.session.usuario.id });
    } catch (erro) {
        erroServidor(res, 'Erro ao buscar avaliações do docente.', erro);
    }
});

app.get('/gestor/avaliacoes', exigirPerfil('gestor'), async (req, res) => {
    try {
        await listarAvaliacoes(res, 'gestor');
    } catch (erro) {
        erroServidor(res, 'Erro ao buscar avaliações.', erro);
    }
});

app.get('/editarAvaliacao/:id', exigirPerfil('gestor'), async (req, res) => {
    try {
        const avaliacao = await Avaliacao.findByPk(req.params.id);
        if (!avaliacao) return res.status(404).send('Avaliação não encontrada.');
        res.render('editarAvaliacao', { avaliacao: avaliacao.toJSON() });
    } catch (erro) {
        erroServidor(res, 'Erro ao carregar avaliação.', erro);
    }
});

app.put('/editarAvaliacao/:id', exigirPerfil('gestor'), async (req, res) => {
    try {
        const avaliacao = await Avaliacao.findByPk(req.params.id);
        if (!avaliacao) return res.status(404).send('Avaliação não encontrada.');
        const nota = Number(req.body.nota);
        if (!Number.isInteger(nota) || nota < 1 || nota > 5) return res.status(400).send('A nota deve ser um número de 1 a 5.');
        await avaliacao.update({ nota, comentario: req.body.comentario || null });
        res.redirect('/gestor/avaliacoes');
    } catch (erro) {
        erroServidor(res, 'Erro ao atualizar avaliação.', erro);
    }
});

app.delete('/deletarAvaliacao/:id', exigirPerfil('gestor'), async (req, res) => {
    try {
        const avaliacao = await Avaliacao.findByPk(req.params.id);
        if (!avaliacao) return res.status(404).send('Avaliação não encontrada.');
        await avaliacao.destroy();
        res.redirect('/gestor/avaliacoes');
    } catch (erro) {
        erroServidor(res, 'Erro ao excluir avaliação.', erro);
    }
});

// Inicialização: atualiza a tabela e cria uma conta inicial de gestor se necessário.
async function iniciarServidor() {
    try {
        await sequelize.authenticate();
        await sequelize.sync();

        const emailAdmin = (process.env.ADMIN_EMAIL || 'admin@futurelab.local').toLowerCase();
        const senhaAdmin = process.env.ADMIN_PASSWORD || 'Futurelab@123';
        const adminExiste = await Usuario.findOne({ where: { email: emailAdmin } });

        if (!adminExiste) {
            await Usuario.create({
                nome: 'Administrador Futurelab',
                email: emailAdmin,
                tipo: 'gestor',
                senha: await bcrypt.hash(senhaAdmin, 10)
            });
            console.log('Conta inicial de gestor criada.');
        } else if (!adminExiste.senha && adminExiste.tipo === 'gestor') {
            // Se a conta inicial já existir no banco antigo, habilita o primeiro acesso.
            await adminExiste.update({ senha: await bcrypt.hash(senhaAdmin, 10) });
            console.log('Senha inicial do gestor configurada.');
        } else if (adminExiste.tipo !== 'gestor') {
            throw new Error(`O e-mail reservado ${emailAdmin} já está cadastrado para outro perfil. Altere ADMIN_EMAIL no ambiente.`);
        }

        app.listen(PORT, () => {
            console.log(`Futurelab em execução: http://localhost:${PORT}`);
            console.log(`Acesso inicial: ${emailAdmin} | senha: ${senhaAdmin}`);
        });
    } catch (erro) {
        console.error('Não foi possível iniciar o Futurelab:', erro);
        process.exit(1);
    }
}

iniciarServidor();
