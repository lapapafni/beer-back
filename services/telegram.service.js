const axios = require("axios");

const TELEGRAM_SERVICE_URL =
  process.env.TELEGRAM_SERVICE_URL || "http://localhost:5000";

class TelegramService {
  async sendBeerCreatedPost(beer) {
    try {
      const { data } = await axios.post(`${TELEGRAM_SERVICE_URL}/send-beer-post`, {
        name: beer.name,
        description: beer.description,
        price: beer.price,
        volume: beer.volume,
        apperanceScore: beer.apperanceScore,
        aromaScore: beer.aromaScore,
        tasteScore: beer.tasteScore,
        aftertasteScore: beer.aftertasteScore,
        imageUrl: beer.imageUrl || "",
      });

      return data;
    } catch (error) {
      console.error("Telegram service error:", error.message);
      return null;
    }
  }

  async editBeerPost(beer) {
    if (!beer.telegramMessageId) return null;

    try {
      const { data } = await axios.patch(`${TELEGRAM_SERVICE_URL}/edit-beer-post`, {
        messageId: beer.telegramMessageId,
        name: beer.name,
        description: beer.description,
        price: beer.price,
        volume: beer.volume,
        apperanceScore: beer.apperanceScore,
        aromaScore: beer.aromaScore,
        tasteScore: beer.tasteScore,
        aftertasteScore: beer.aftertasteScore,
        imageUrl: beer.imageUrl || "",
        allowRecreateOnMediaMismatch: true,
      });

      return data;
    } catch (error) {
      console.error("Telegram service error:", error.message);
      return null;
    }
  }
}

module.exports = new TelegramService();