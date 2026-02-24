const express = require("express");
const cors = require("cors");
const path = require("path");
const morgan = require("morgan");
const fileUpload = require("express-fileupload");

const sequelize = require("./db");
const beerRoutes = require("./routes/beer.route");
const reviewRoutes = require("./routes/review.route");
const authRoutes = require("./routes/auth.route");

const app = express();

app.use(morgan("dev"));
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/static", express.static(path.resolve(__dirname, "static")));
app.use("/beer_images", express.static(path.resolve(__dirname, "beer_images")));
app.use(fileUpload({}));

app.use("/api/beers", beerRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/reviews", reviewRoutes);

const start = async () => {
  try {
    await sequelize.authenticate();
    await sequelize.sync();
    console.log("DB connected");
  } catch (error) {
    console.error("DB connection error:", error);
  }
};

start();

module.exports = app;
