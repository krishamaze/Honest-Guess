import { Router, type IRouter } from "express";
import healthRouter from "./health";
import accountsRouter from "./accounts";
import friendsRouter from "./friends";

const router: IRouter = Router();

router.use(healthRouter);
router.use(accountsRouter);
router.use(friendsRouter);

export default router;
