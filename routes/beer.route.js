const express = require('express')
const router = express.Router()

const beerController = require('../controllers/beer.controller')

const authMiddleware = require('../middleware/authMiddleware');

router.get('/',  beerController.getAll)
router.get('/:id', beerController.getOne)
router.post('/', authMiddleware, beerController.create)
router.put('/:id', authMiddleware, beerController.update)
router.delete('/:id', authMiddleware, beerController.delete)

module.exports = router

