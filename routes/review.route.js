const express = require("express");
const router = express.Router();

const reviewController = require("../controllers/review.controller");
const authMiddleware = require("../middleware/authMiddleware");

router.get("/", reviewController.getAll);
router.get("/beers/:beerId/reviews", reviewController.getByBeer);
router.get("/users/:userId/reviews", authMiddleware, reviewController.getByUser);
router.get("/:id", reviewController.getOne);

router.post("/", authMiddleware, reviewController.create);
router.put("/:id", authMiddleware, reviewController.update);
router.delete("/:id", authMiddleware, reviewController.delete);

module.exports = router;
