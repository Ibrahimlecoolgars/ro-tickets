import { Router } from "express";
import { routesSante } from "./sante.routes.js";

export const routesApi = Router();

routesApi.use("/sante", routesSante);
