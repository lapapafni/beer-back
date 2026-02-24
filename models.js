const sequelize = require('./db')
const { DataTypes } = require("sequelize")


const Beer = sequelize.define('Beers', {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },
    name: {
        type: DataTypes.STRING(250),
        allowNull: false,
        validate: {
            notEmpty: true,
            len: [1, 250]
        }
    },
    description: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: ''
    },
    price: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        defaultValue: 0
    },
    volume: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        defaultValue: 0
    },
    imagePath: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: ''
    },
    apperanceScore: {
        type: DataTypes.SMALLINT,
        allowNull: false,
        defaultValue: 0,
        validate: {
            min: 0,
            max: 10
        }
    },
    aromaScore: {
        type: DataTypes.SMALLINT,
        allowNull: false,
        defaultValue: 0,
        validate: {
            min: 0,
            max: 10
        }
    },
    tasteScore: {
        type: DataTypes.SMALLINT,
        allowNull: false,
        defaultValue: 0,
        validate: {
            min: 0,
            max: 10
        }
    },
    aftertasteScore: {
        type: DataTypes.SMALLINT,
        allowNull: false,
        defaultValue: 0,
        validate: {
            min: 0,
            max: 10
        }
    },
    telegramMessageId: {
        type: DataTypes.BIGINT,
        allowNull: false,
        defaultValue: 0
    },
    telegramData: {
        type: DataTypes.DATE,
        allowNull: false
    }
}, {
    timestamps: true
});


const User = sequelize.define('User', {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },
    username: {
        type: DataTypes.STRING(100),
        allowNull: false,
        unique: true
    },
    email: {
        type: DataTypes.STRING(150),
        allowNull: false,
        unique: true
    },
    password: {
        type: DataTypes.STRING,
        allowNull: false
    },
    role: {
        type: DataTypes.ENUM('admin', 'moderator', 'user'),
        defaultValue: 'user'
    }
}, {
    timestamps: true
});


const Review = sequelize.define('Review', {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },
    content: {
        type: DataTypes.TEXT,
        allowNull: false
    },
    apperanceScore: {
        type: DataTypes.SMALLINT,
        validate: {
            min: 0,
            max: 5
        }
    },
    aromaScore: {
        type: DataTypes.SMALLINT,
        validate: {
            min: 0,
            max: 5
        }
    },
    tasteScore: {
        type: DataTypes.SMALLINT,
        validate: {
            min: 0,
            max: 5
        }
    },
    aftertasteScore: {
        type: DataTypes.SMALLINT,
        validate: {
            min: 0,
            max: 5
        }
    }
}, {
    indexes: [
        {
            unique: true,
            fields: ['userId', 'beerId']
        }
    ]
});


Beer.hasMany(Review, { foreignKey: 'beerId', onDelete: 'CASCADE' });
Review.belongsTo(Beer, { foreignKey: 'beerId' });

User.hasMany(Review, { foreignKey: 'userId', onDelete: 'CASCADE' });
Review.belongsTo(User, { foreignKey: 'userId' });

module.exports = { Beer, User, Review };