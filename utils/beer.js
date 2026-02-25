const config = require("config");

function withBeerImageUrl(beer) {
  const beerData = typeof beer.toJSON === "function" ? beer.toJSON() : { ...beer };

  if (beerData.imagePath) {
    const baseUrl = (config.has("PUBLIC_BASE_URL") && config.get("PUBLIC_BASE_URL")) ||
      process.env.PUBLIC_BASE_URL ||
      "";
    if (baseUrl && !/^https?:\/\//i.test(String(beerData.imagePath))) {
      beerData.imageUrl = `${baseUrl}/${String(beerData.imagePath).replace(/^\/+/, "")}`;
    } else {
      beerData.imageUrl = beerData.imagePath;
    }
  }

  return beerData;
}

module.exports = {
  withBeerImageUrl,
};