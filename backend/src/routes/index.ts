import { Router } from "express";
import { routesSante } from "./sante.routes.js";
import { routesAuthentification } from "./auth.routes.js";

export const routesApi = Router();

routesApi.use("/sante", routesSante);
routesApi.use("/auth", routesAuthentification);
