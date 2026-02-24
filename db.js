const { Sequelize } = require("sequelize");
const config = require("config");

const dbUrl = `postgres://${config.get("db_user")}:${config.get("db_password")}@${config.get(
  "db_host"
)}:${config.get("portDb")}/${config.get("db_name")}`;

const sequelize = new Sequelize(dbUrl, {
  dialect: "postgres",
  protocol: "postgres",
  dialectOptions: {
    ssl:
      process.env.NODE_ENV === "production"
        ? {
            require: true,
            rejectUnauthorized: false,
          }
        : false,
  },
  logging: false,
});

module.exports = sequelize;
