import { Router, type IRouter } from "express";
import healthRouter from "./health";
import accountsRouter from "./accounts";
import friendsRouter from "./friends";
import inboxRouter from "./inbox";
import postsRouter from "./posts";

const router: IRouter = Router();

router.use(healthRouter);
router.use(accountsRouter);
router.use(friendsRouter);
router.use(inboxRouter);
router.use(postsRouter);

export default router;
