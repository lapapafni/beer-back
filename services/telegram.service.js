const axios = require("axios");

const TELEGRAM_SERVICE_URL =
  process.env.TELEGRAM_SERVICE_URL || "http://localhost:5000";

class TelegramService {
  async sendBeerCreatedPost(beer) {
    try {
      await axios.post(`${TELEGRAM_SERVICE_URL}/send-beer-post`, {
        name: beer.name,
        description: beer.description,
        price: beer.price,
        volume: beer.volume,
      });
    } catch (error) {
      console.error("Telegram service error:", error.message);
    }
  }
}

module.exports = new TelegramService();