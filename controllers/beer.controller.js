const path = require("path");
const fs = require("fs-extra");
const crypto = require("crypto");
const { Op, Sequelize } = require("sequelize");
const config = require("config");
const { Beer } = require("../models");
const { parsePagination, buildPaginationResponse } = require("../utils/pagination");
const { withBeerImageUrl } = require("../utils/beer");
const TelegramService = require("../services/telegram.service");

const TELEGRAM_IMAGES_FOLDER = path.join(__dirname, "..", "beer_images");
const STATIC_IMAGES_FOLDER = path.join(__dirname, "..", "static", "beers");
const UPLOADS_FOLDER = path.join(__dirname, "..", "uploads");

const TELEGRAM_IMAGES_URL = "/beer_images/";
const STATIC_IMAGES_URL = "/static/beers/";

const requireAdmin = (req, res) => {
  if (!req.user || req.user.role !== "admin") {
    res.status(403).json({ message: "Нет доступа" });
    return false;
  }

  return true;
};

const ensureFolders = async () => {
  await Promise.all([
    fs.ensureDir(TELEGRAM_IMAGES_FOLDER),
    fs.ensureDir(STATIC_IMAGES_FOLDER),
    fs.ensureDir(UPLOADS_FOLDER),
  ]);
};



const generateFileName = (originalName = "") => {
  const timestamp = Date.now();
  const hash = crypto.randomBytes(8).toString("hex");
  const ext = path.extname(originalName) || ".jpg";
  return `beer_${timestamp}_${hash}${ext}`;
};



const resolveImageAbsolutePath = (imagePath) => {
  const normalizedPath = String(imagePath).replace(/^[\\/]+/, "");
  return path.join(__dirname, "..", normalizedPath);
};



const buildPublicImageUrl = (req, imagePath) => {
  if (!imagePath) return "";
  if (/^https?:\/\//i.test(String(imagePath))) return String(imagePath);
  const baseUrl = (config.has("PUBLIC_BASE_URL") && config.get("PUBLIC_BASE_URL")) || process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get("host")}`;
  const normalized = "/" + String(imagePath).replace(/^\/+/g, "");
  return `${baseUrl}${normalized}`;
};



const deleteImageFile = async (imagePath) => {
  if (!imagePath) {
    return;
  }

  try {
    const fullPath = resolveImageAbsolutePath(imagePath);
    const exists = await fs.pathExists(fullPath);

    if (exists) {
      await fs.remove(fullPath);
    }
  } catch (error) {
    console.warn(`Не удалось удалить изображение: ${imagePath}`, error.message);
  }
};



const uploadImageFromRequest = async (req) => {
  if (!req.files || !req.files.image) {
    return null;
  }

  const image = req.files.image;
  const fileName = generateFileName(image.name);
  const savePath = path.join(STATIC_IMAGES_FOLDER, fileName);

  await image.mv(savePath);
  return `${STATIC_IMAGES_URL}${fileName}`;
};



exports.getAll = async (req, res) => {
  try {
    await ensureFolders();

    const { page, limit, offset } = parsePagination(req.query);
    const sort = req.query.sort || "createdAt";
    const order = req.query.order === "ASC" ? "ASC" : "DESC";
    const rated = req.query.rated;
    const search = req.query.search;
    const hasImage = req.query.hasImage;

    const where = {};

    if (rated === "true") {
      where[Op.or] = [
        { apperanceScore: { [Op.gt]: 0 } },
        { aromaScore: { [Op.gt]: 0 } },
        { tasteScore: { [Op.gt]: 0 } },
        { aftertasteScore: { [Op.gt]: 0 } },
      ];
    }

    if (rated === "false") {
      where[Op.and] = [
        { apperanceScore: { [Op.eq]: 0 } },
        { aromaScore: { [Op.eq]: 0 } },
        { tasteScore: { [Op.eq]: 0 } },
        { aftertasteScore: { [Op.eq]: 0 } },
      ];
    }

    if (hasImage === "true") {
      where.imagePath = { [Op.ne]: "" };
    } else if (hasImage === "false") {
      where.imagePath = { [Op.eq]: "" };
    }

    if (search) {
      where.name = { [Op.iLike]: `%${search}%` };
    }

    let orderOption = [["telegramMessageId", "DESC"]];
    const allowedSortFields = [
      "apperanceScore",
      "aromaScore",
      "tasteScore",
      "aftertasteScore",
      "price",
      "volume",
    ];

    if (allowedSortFields.includes(sort)) {
      orderOption = [[sort, order]];
    } else if (sort === "totalScore") {
      orderOption = [
        [
          Sequelize.literal(
            '("apperanceScore" + "aromaScore" + "tasteScore" + "aftertasteScore") / 4'
          ),
          order,
        ],
      ];
    }

    const { count, rows } = await Beer.findAndCountAll({
      where,
      limit,
      offset,
      order: orderOption,
    });

    return res.json(
      buildPaginationResponse({
        count,
        page,
        limit,
        items: rows.map(withBeerImageUrl),
      })
    );
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Ошибка получения пива" });
  }
};

exports.getOne = async (req, res) => {
  try {
    await ensureFolders();

    const { id } = req.params;
    const beer = await Beer.findByPk(id);

    if (!beer) {
      return res.status(404).json({ message: "Пиво не найдено" });
    }

    return res.json(withBeerImageUrl(beer));
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Ошибка получения пива" });
  }
};

exports.create = async (req, res) => {
  try {
    await ensureFolders();

    if (!requireAdmin(req, res)) {
      return;
    }

    const {
      name,
      description,
      price,
      volume,
      apperanceScore,
      aromaScore,
      tasteScore,
      aftertasteScore,
      telegramMessageId,
      telegramData,
      imagePath,
    } = req.body;

    if (!name) {
      return res.status(400).json({ message: "Название обязательно" });
    }

    const uploadedImagePath = await uploadImageFromRequest(req);
    const finalImagePath = uploadedImagePath || imagePath || "";

    const beer = await Beer.create({
      name,
      description: description || "",
      price: price || 0,
      volume: volume || 0,
      apperanceScore: apperanceScore || 0,
      aromaScore: aromaScore || 0,
      tasteScore: tasteScore || 0,
      aftertasteScore: aftertasteScore || 0,
      telegramMessageId: telegramMessageId || 0,
      telegramData: telegramData || new Date(),
      imagePath: finalImagePath,
    });

    const imageUrl = buildPublicImageUrl(req, finalImagePath);
    const tg = await TelegramService.sendBeerCreatedPost({
      ...beer.toJSON(),
      imageUrl,
    });

    if (tg?.messageId) {
      await beer.update({ telegramMessageId: tg.messageId, telegramData: new Date() });
    }

    return res.status(201).json(withBeerImageUrl(beer));
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Ошибка создания пива" });
  }
};

exports.update = async (req, res) => {
  try {
    await ensureFolders();

    if (!requireAdmin(req, res)) {
      return;
    }

    const { id } = req.params;
    const beer = await Beer.findByPk(id);

    if (!beer) {
      return res.status(404).json({ message: "Пиво не найдено" });
    }

    const updateData = { ...req.body };
    const uploadedImagePath = await uploadImageFromRequest(req);

    if (uploadedImagePath) {
      await deleteImageFile(beer.imagePath);
      updateData.imagePath = uploadedImagePath;
    }

    if (req.body.removeImage === "true") {
      await deleteImageFile(beer.imagePath);
      updateData.imagePath = "";
    }

    await beer.update(updateData);
    const updatedBeer = await Beer.findByPk(id);

    const imageUrl = buildPublicImageUrl(req, updatedBeer.imagePath);
    const tg = await TelegramService.editBeerPost({
      ...updatedBeer.toJSON(),
      imageUrl,
    });

    if (tg?.messageId && tg.messageId !== updatedBeer.telegramMessageId) {
      await updatedBeer.update({ telegramMessageId: tg.messageId, telegramData: new Date() });
    }

    return res.json({
      message: "Пиво обновлено",
      beer: withBeerImageUrl(updatedBeer),
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Ошибка обновления пива" });
  }
};

exports.delete = async (req, res) => {
  try {
    await ensureFolders();

    if (!requireAdmin(req, res)) {
      return;
    }

    const { id } = req.params;
    const beer = await Beer.findByPk(id);

    if (!beer) {
      return res.status(404).json({ message: "Пиво не найдено" });
    }

    await deleteImageFile(beer.imagePath);
    await beer.destroy();

    return res.json({ message: "Пиво удалено" });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Ошибка удаления пива" });
  }
};

exports.syncTelegramImages = async (req, res) => {
  try {
    if (!requireAdmin(req, res)) {
      return;
    }

    const beers = await Beer.findAll({
      where: {
        [Op.or]: [{ imagePath: "" }, { imagePath: { [Op.like]: `${TELEGRAM_IMAGES_URL}%` } }],
      },
    });

    const telegramFiles = await fs.readdir(TELEGRAM_IMAGES_FOLDER);
    let updated = 0;

    for (const beer of beers) {
      if (!beer.telegramMessageId) {
        continue;
      }

      const matchingFile = telegramFiles.find(
        (file) =>
          file.includes(`_${beer.telegramMessageId}.`) ||
          file.includes(`_${beer.telegramMessageId}`)
      );

      if (!matchingFile) {
        continue;
      }

      const imagePath = `${TELEGRAM_IMAGES_URL}${matchingFile}`;
      if (beer.imagePath !== imagePath) {
        await beer.update({ imagePath });
        updated += 1;
      }
    }

    return res.json({
      message: "Синхронизация завершена",
      updated,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Ошибка синхронизации изображений" });
  }
};
