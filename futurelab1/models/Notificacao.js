const { DataTypes } = require('sequelize');
const sequelize = require('../config/bd');

const Notificacao = sequelize.define('Notificacao', {
    id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },
    titulo: {
        type: DataTypes.STRING(120),
        allowNull: false,
        validate: { notEmpty: true, len: [3, 120] }
    },
    mensagem: {
        type: DataTypes.TEXT,
        allowNull: false,
        validate: { notEmpty: true, len: [3, 3000] }
    },
    destinatario: {
        type: DataTypes.ENUM('todos', 'discente', 'docente', 'gestor'),
        allowNull: false,
        defaultValue: 'todos'
    }
}, {
    timestamps: true,
    tableName: 'Notificacoes'
});

module.exports = Notificacao;
