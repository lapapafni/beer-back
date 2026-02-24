function withBeerImageUrl(beer) {
  const beerData = typeof beer.toJSON === "function" ? beer.toJSON() : { ...beer };

  if (beerData.imagePath) {
    beerData.imageUrl = beerData.imagePath;
  }

  return beerData;
}

module.exports = {
  withBeerImageUrl,
};
