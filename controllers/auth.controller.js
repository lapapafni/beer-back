const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const config = require("config");
const { User } = require("../models");

const jwtSecret = config.get("jwt");

const generateToken = (user) =>
  jwt.sign(
    {
      id: user.id,
      role: user.role,
    },
    jwtSecret,
    { expiresIn: "7d" }
  );

const sanitizeUser = (userInstance) => {
  const user = userInstance.toJSON();
  delete user.password;
  return user;
};

exports.register = async (req, res) => {
  try {
    const { username, email, password } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({ message: "Заполните все поля" });
    }

    const candidate = await User.findOne({ where: { email } });
    if (candidate) {
      return res.status(400).json({ message: "Email уже занят" });
    }

    const hashPassword = await bcrypt.hash(password, 5);

    const user = await User.create({
      username,
      email,
      password: hashPassword,
      role: "user",
    });

    const token = generateToken(user);
    return res.json({ token, user: sanitizeUser(user) });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ message: "Ошибка регистрации" });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ where: { email } });
    if (!user) {
      return res.status(400).json({ message: "Пользователь не найден" });
    }

    const comparePassword = await bcrypt.compare(password, user.password);
    if (!comparePassword) {
      return res.status(400).json({ message: "Неверный пароль" });
    }

    const token = generateToken(user);
    return res.json({ token, user: sanitizeUser(user) });
  } catch (e) {
    return res.status(500).json({ message: "Ошибка логина" });
  }
};
