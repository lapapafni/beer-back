const { Review, User, Beer } = require("../models");
const { parsePagination, buildPaginationResponse } = require("../utils/pagination");

exports.create = async (req, res) => {
  try {
    const { content, beerId, apperanceScore, aromaScore, tasteScore, aftertasteScore } = req.body;

    const review = await Review.create({
      content,
      beerId,
      userId: req.user.id,
      apperanceScore,
      aromaScore,
      tasteScore,
      aftertasteScore,
    });

    const user = await User.findByPk(req.user.id, {
      attributes: ["id", "username"],
    });

    return res.status(201).json({
      ...review.toJSON(),
      User: user,
    });
  } catch (error) {
    if (error.name === "SequelizeUniqueConstraintError") {
      return res.status(409).json({
        message: "Вы уже оставили рецензию на это пиво",
      });
    }

    console.error(error);
    return res.status(500).json({
      message: "Ошибка создания рецензии",
    });
  }
};

exports.getByBeer = async (req, res) => {
  try {
    const { beerId } = req.params;
    const { page, limit, offset } = parsePagination(req.query);

    const beer = await Beer.findByPk(beerId);
    if (!beer) {
      return res.status(404).json({ message: "Пиво не найдено" });
    }

    const { count, rows } = await Review.findAndCountAll({
      where: { beerId },
      limit,
      offset,
      order: [["createdAt", "DESC"]],
      include: [
        {
          model: User,
          attributes: ["id", "username"],
        },
      ],
    });

    return res.json(buildPaginationResponse({ count, page, limit, items: rows }));
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      message: "Ошибка получения рецензий",
    });
  }
};

exports.getByUser = async (req, res) => {
  try {
    const { userId } = req.params;
    const { page, limit, offset } = parsePagination(req.query);

    const { count, rows } = await Review.findAndCountAll({
      where: { userId },
      limit,
      offset,
      order: [["createdAt", "DESC"]],
      include: [
        {
          model: Beer,
          attributes: ["id", "name"],
        },
      ],
    });

    return res.json(buildPaginationResponse({ count, page, limit, items: rows }));
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      message: "Ошибка получения рецензий пользователя",
    });
  }
};

exports.getAll = async (req, res) => {
  try {
    const { page, limit, offset } = parsePagination(req.query);
    const beerId = req.query.beerId;

    const where = {};
    if (beerId) {
      where.beerId = beerId;
    }

    const { count, rows } = await Review.findAndCountAll({
      where,
      limit,
      offset,
      order: [["createdAt", "DESC"]],
    });

    return res.json(buildPaginationResponse({ count, page, limit, items: rows }));
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      message: "Ошибка получения рецензий",
    });
  }
};

exports.getOne = async (req, res) => {
  try {
    const { id } = req.params;

    const review = await Review.findByPk(id, {
      include: [
        { model: User, attributes: ["id", "username"] },
        { model: Beer, attributes: ["id", "name"] },
      ],
    });

    if (!review) {
      return res.status(404).json({ message: "Рецензия не найдена" });
    }

    return res.json(review);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Ошибка получения рецензии" });
  }
};

exports.update = async (req, res) => {
  try {
    const { id } = req.params;
    const { content, apperanceScore, aromaScore, tasteScore, aftertasteScore } = req.body;

    const review = await Review.findByPk(id);

    if (!review) {
      return res.status(404).json({ message: "Рецензия не найдена" });
    }

    if (review.userId !== req.user.id) {
      return res.status(403).json({ message: "Нет доступа" });
    }

    await review.update({
      content,
      apperanceScore,
      aromaScore,
      tasteScore,
      aftertasteScore,
    });

    return res.json({ message: "Рецензия обновлена" });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Ошибка обновления" });
  }
};

exports.delete = async (req, res) => {
  try {
    const { id } = req.params;

    const review = await Review.findByPk(id);

    if (!review) {
      return res.status(404).json({ message: "Рецензия не найдена" });
    }

    if (review.userId !== req.user.id && !["admin", "moderator"].includes(req.user.role)) {
      return res.status(403).json({ message: "Нет доступа" });
    }

    await review.destroy();

    return res.json({ message: "Рецензия удалена" });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Ошибка удаления" });
  }
};
