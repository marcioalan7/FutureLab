
const express = require('express')
const exphbs = require('express-handlebars')
const app = express()
const sequelize = require('./config/bd')
const methodOverride = require('method-override');

const Usuario = require('./models/inserirUsuario.model')
const Pergunta = require("./models/Pergunta");
const Avaliacao = require("./models/Avaliacao");

require('./models/relacionamentos')

const session = require('express-session');
const bcrypt = require('bcryptjs');

app.engine(
    'handlebars',
    exphbs.engine({
        defaultLayout: false,
        helpers: {
            eq: (a, b) => a === b
        }
    })
);

app.set(
    'view engine', 
    'handlebars'
);

app.use(express.json())
app.use(express.urlencoded({ extended: true }))
app.use(methodOverride('_method'));
app.use(express.static('public'));

app.use(session({
    secret: 'futurelab-chave-secreta',
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        maxAge: 1000 * 60 * 60
    }
}));

app.get(
    '/login',
    (req, res) => {
        res.render('login');
    }
);

app.post('/login', async (req, res) => {
    const { usuario, senha } = req.body;

    try {
        const usuarioEncontrado = await Usuario.findOne({
            where: {
                email: usuario
            }
        });

        if (!usuarioEncontrado) {
            return res.render('login', {
                erro: 'E-mail ou senha incorretos.'
            });
        }

        const senhaCorreta = await bcrypt.compare(
            senha,
            usuarioEncontrado.senha
        );

        if (!senhaCorreta) {
            return res.render('login', {
                erro: 'E-mail ou senha incorretos.'
            });
        }

        req.session.usuario = {
            id: usuarioEncontrado.id,
            nome: usuarioEncontrado.nome,
            email: usuarioEncontrado.email,
            tipo: usuarioEncontrado.tipo
        };

        const destinos = {
            discente: '/discente',
            docente: '/docente',
            gestor: '/gestor'
        };

        res.redirect(destinos[usuarioEncontrado.tipo]);

    } catch (erro) {
        console.error('Erro no login:', erro);
        res.status(500).send('Erro ao realizar login.');
    }
});

app.get('/logout', (req, res) => {
    req.session.destroy((erro) => {
        if (erro) {
            return res.status(500).send('Erro ao sair.');
        }

        res.clearCookie('connect.sid');
        res.redirect('/login');
    });
});

app.use((req, res, next) => {

    if (req.path === '/login') {
        return next();
    }

    if (!req.session.usuario) {
        return res.redirect('/login');
    }

    const tipo = req.session.usuario.tipo;
    const caminho = req.path;

    const rotasGestor = [
        '/gestor',
        '/usuarios',
        '/inserirUsuario',
        '/editarUsuario',
        '/deletarUsuario',
        '/inserirPergunta',
        '/editarPergunta',
        '/deletarPergunta',
        '/editarAvaliacao',
        '/deletarAvaliacao'
    ];

    const rotasDocente = ['/docente'];

    const rotasDiscente = [
        '/discente',
        '/perfilDocente',
        '/avaliarDocente'
    ];

    if (rotasGestor.some(r => caminho.startsWith(r)) && tipo !== 'gestor') {
        return res.status(403).send('Acesso não autorizado.');
    }

    if (rotasDocente.some(r => caminho.startsWith(r)) && tipo !== 'docente') {
        return res.status(403).send('Acesso não autorizado.');
    }

    if (rotasDiscente.some(r => caminho.startsWith(r)) && tipo !== 'discente') {
        return res.status(403).send('Acesso não autorizado.');
    }

    next();
});

app.get(
    '/gestor',
    (req, res) => {
        res.render('gestor')
    }
);

app.get(
    '/discente', 
    async (req, res) => {
    try {
        const docentes = await Usuario.findAll({
            where: {
                tipo: 'docente'
            }
        });

        res.render('discente', {
            docentes: docentes.map(docente => docente.toJSON())
        });

    } catch (erro) {
        console.log(erro);
        res.status(500).send('Erro ao carregar os docentes.');
    }
    }
);

app.get(
    '/perfilDocente/:id', 
    async (req, res) => {
    try {
        const docente = await Usuario.findByPk(req.params.id);
        if (!docente) {
            return res.status(404).send('Docente não encontrado.');
        }
        res.render('perfilDocente', {
            docente: docente.toJSON()
        });
    } catch (erro) {
        console.log(erro);
        res.status(500).send('Erro ao carregar o perfil.');
    }
}
);

app.get(
    '/docente', 
    (req, res) => {
    res.render('docente');
    }
);

app.get(
    '/inserirPergunta',
    async (req, res) => {
        res.render('inserirPergunta')
    }
);

app.post(
    '/inserirPergunta',
    async (req, res) => {
        const { pergunta } = req.body;
        try { await Pergunta.create({ pergunta });
        res.redirect('/gestor/perguntas');
    } catch (erro) {
        console.error('Erro ao inserir pergunta:', erro);
        res.status(500).send('Erro ao inserir pergunta');
    }
    }
);

app.get(
    '/docente/perguntas', 
    async (req, res) => {
    try {
        const perguntas = await Pergunta.findAll();
        res.render('perguntas', {
            perguntas: perguntas.map(
                pergunta => pergunta.toJSON()
            ),
            origem: 'docente'
        });
    } catch (erro) {
        console.error('Erro ao buscar perguntas:', erro);
        res.status(500).send('Erro ao buscar perguntas');
    }
});

app.get(
    '/gestor/perguntas', 
    async (req, res) => {
    try {
        const perguntas = await Pergunta.findAll();
        res.render('perguntas', {
            perguntas: perguntas.map(
                pergunta => pergunta.toJSON()
            ),
            origem: 'gestor'
        });
    } catch (erro) {
        console.error('Erro ao buscar perguntas:', erro);
        res.status(500).send('Erro ao buscar perguntas');
    }
});

app.get(
    '/editarPergunta/:id',
    async (req, res) => {
        const id = req.params.id;
        const pergunta = await Pergunta.findByPk(id);
        res.render('editarPergunta', { pergunta: pergunta.toJSON() });
    }
);

app.put(
    '/editarPergunta/:id',
    async (req, res) => {
        const { pergunta } = req.body;
        await Pergunta.update(
            {
                pergunta
            },
            {
                where: {
                    id: req.params.id
                }
            }
        )

        res.redirect('/gestor/perguntas');
    }
);

app.delete(
    '/deletarPergunta/:id',
    async (req, res) => {
        await Pergunta.destroy({
            where: {
                id: req.params.id
            }
        })

        res.redirect('/gestor/perguntas');

    }
);

app.get(
    '/inserirUsuario',
    (req, res) => {
        res.render('inserirUsuario')
    }
);

app.post(
    '/inserirUsuario',
    async (req, res) => {
        const {
            nome,
            email,
            idade,
            tipo,
            telefone,
            disciplina,
            formacao,
            senha
        } = req.body;

        try {
            const senhaCriptografada = await bcrypt.hash(senha, 10);

            await Usuario.create({
                nome,
                email,
                idade,
                tipo,
                telefone,
                disciplina,
                formacao,
                senha: senhaCriptografada
            });

            res.redirect('/usuarios');

        } catch (erro) {
            console.error('Erro ao inserir usuário:', erro);
            res.status(500).send('Erro ao inserir usuário');
        }
    }
);

app.get(
    '/usuarios',
    async (req, res) => {
        try {
            const usuarios = await Usuario.findAll();
            res.render('usuarios', { usuarios: usuarios.map(usuario => usuario.toJSON())});
        } catch (erro) {
            console.error('Erro ao buscar usuários:', erro);
            res.status(500).send('Erro ao buscar usuários');
        }
    }
);

app.get(
    '/editarUsuario/:id',
    async (req, res) => {
        const id = req.params.id;
        const usuario = await Usuario.findByPk(id);
        res.render('editarUsuario', { usuario: usuario.toJSON() });
    }
);

app.put(
    '/editarUsuario/:id',
    async (req, res) => {
        const { nome, email, idade, tipo } = req.body;
        await Usuario.update(
            {
                nome,
                email,
                idade,
                tipo
            },
            {
                where: {
                    id: req.params.id
                }
            }
        )

        res.redirect('/usuarios');
    }
);

app.delete(
    '/deletarUsuario/:id',
    async (req, res) => {
        await Usuario.destroy({
            where: {
                id: req.params.id
            }
        })

        res.redirect('/usuarios');

    }
);

/*app.get(
    '/inserirAvaliacao',
    async (req, res) => {

        const usuarios = await Usuario.findAll();
        const perguntas = await Pergunta.findAll();

        res.render('inserirAvaliacao', {
            usuarios: usuarios.map(usuario => usuario.toJSON()),
            perguntas: perguntas.map(pergunta => pergunta.toJSON())
        });
    }
);

app.post(
    '/inserirAvaliacao',
    async (req, res) => {

        const {
            nota,
            comentario,
            usuarioId,
            perguntaId
        } = req.body;

        try {

            await Avaliacao.create({
                nota,
                comentario,
                usuarioId,
                perguntaId
            });

            res.redirect('/avaliacoes');

        } catch (erro) {

            console.error('Erro ao inserir avaliação:', erro);

            res.status(500).send(
                'Erro ao inserir avaliação'
            );
        }
    }
);*/

app.post(
    '/avaliarDocente/:id',
    async (req, res) => {
        try {
            const docenteId = req.params.id;
            const discente = await Usuario.findOne({
                where: {
                    tipo: 'discente'
                }
            });

            if (!discente) {
                return res.status(404).send(
                    'Nenhum discente encontrado.'
                );
            }

            const discenteId = discente.id;
            const comentario = req.body.comentario;
            const perguntas = await Pergunta.findAll();
            for (const pergunta of perguntas) {
                const nota = req.body[`nota_${pergunta.id}`];
                if (nota) {
                    await Avaliacao.create({
                        nota: nota,
                        comentario: comentario,
                        discenteId: discenteId,
                        docenteId: docenteId,
                        perguntaId: pergunta.id
                    });

                }
            }
            res.redirect('/discente');
        } catch (erro) {
            console.error(
                'Erro ao salvar avaliação:',
                erro
            );
            res.status(500).send(
                'Erro ao salvar avaliação.'
            );
        }
    }
);

app.get(
    '/avaliarDocente/:id',
    async (req, res) => {
        try {
            const docente = await Usuario.findOne({
                where: {
                    id: req.params.id,
                    tipo: 'docente'
                }
            });

            if (!docente) {
                return res.status(404).send(
                    'Docente não encontrado.'
                );
            }
            const perguntas = await Pergunta.findAll();
            res.render('avaliarDocente', {
                docente: docente.toJSON(),
                perguntas: perguntas.map(
                    pergunta => pergunta.toJSON()
                )
            });
        } catch (erro) {
            console.error(
                'Erro ao carregar avaliação:',
                erro
            );
            res.status(500).send(
                'Erro ao carregar avaliação.'
            );
        }
    }
);

app.get(
    '/docente/avaliacoes', 
    async (req, res) => {
    try {
        const avaliacoes = await Avaliacao.findAll({
            include: [
                {
                    model: Usuario,
                    as: 'discente',
                    attributes: ['id', 'nome']
                },
                {
                    model: Usuario,
                    as: 'docente',
                    attributes: ['id', 'nome']
                },
                {
                    model: Pergunta,
                    as: 'pergunta',
                    attributes: ['id', 'pergunta']
                }
            ]
        });
        res.render('avaliacoes', {
            avaliacoes: avaliacoes.map(
                avaliacao => avaliacao.toJSON()
            ),
            origem: 'docente'
        });
    } catch (erro) {
        console.error('Erro ao buscar avaliações:', erro);
        res.status(500).send('Erro ao buscar avaliações');
    }
});

app.get(
    '/gestor/avaliacoes', 
    async (req, res) => {
    try {
        const avaliacoes = await Avaliacao.findAll({
            include: [
                {
                    model: Usuario,
                    as: 'discente',
                    attributes: ['id', 'nome']
                },
                {
                    model: Usuario,
                    as: 'docente',
                    attributes: ['id', 'nome']
                },
                {
                    model: Pergunta,
                    as: 'pergunta',
                    attributes: ['id', 'pergunta']
                }
            ]
        });
        res.render('avaliacoes', {
            avaliacoes: avaliacoes.map(
                avaliacao => avaliacao.toJSON()
            ),
            origem: 'gestor'
        });
    } catch (erro) {
        console.error('Erro ao buscar avaliações:', erro);
        res.status(500).send('Erro ao buscar avaliações');
    }
});

app.get(
    '/editarAvaliacao/:id',
    async (req, res) => {

        try {

            const avaliacao = await Avaliacao.findByPk(
                req.params.id
            );

            res.render(
                'editarAvaliacao',
                {
                    avaliacao: avaliacao.toJSON()
                }
            );

        } catch (erro) {

            console.error(
                'Erro ao buscar avaliação:',
                erro
            );

            res.status(500).send(
                'Erro ao buscar avaliação'
            );
        }
    }
);

app.put(
    '/editarAvaliacao/:id',
    async (req, res) => {

        try {

            const {
                nota,
                comentario
            } = req.body;

            await Avaliacao.update(
                {
                    nota,
                    comentario
                },
                {
                    where: {
                        id: req.params.id
                    }
                }
            );

            res.redirect('/gestor/avaliacoes');

        } catch (erro) {

            console.error(
                'Erro ao atualizar avaliação:',
                erro
            );

            res.status(500).send(
                'Erro ao atualizar avaliação'
            );
        }
    }
);

app.delete(
    '/deletarAvaliacao/:id',
    async (req, res) => {

        try {

            await Avaliacao.destroy({
                where: {
                    id: req.params.id
                }
            });

            res.redirect('/gestor/avaliacoes');

        } catch (erro) {

            console.error(
                'Erro ao excluir avaliação:',
                erro
            );

            res.status(500).send(
                'Erro ao excluir avaliação'
            );
        }
    }
);

async function conectarBD() {
    try{
        await sequelize.sync({alter: true});
        console.log('Conexão com o banco de dados estabelecida com sucesso!')
    } catch (erro) {
        console.error('Erro ao conectar:', erro);
    }
};



conectarBD();

app.listen(
    3000,
    () => console.log('Servidor em execução')
);