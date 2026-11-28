import { Router } from "express";
import { randomUUID } from "node:crypto";
import { GetGarageResponse, MarkGarageServiceBody, MarkGarageServiceParams, MarkGarageServiceResponse } from "@workspace/api-zod";
import { identity } from "../lib/redline-identity";
import { inAccount } from "../lib/ride-reminders/store";
import { garageMileage, garageOverview, cancelServiceAlerts } from "../lib/garage";
import { requireBikeAccess } from "../lib/garage-access";

const router = Router();
router.use((req, res, next) => {
  void identity(req, true).then(user => {
    if (req.header("X-Reminder-Account") && req.header("X-Reminder-Account") !== user!.id)
      res.status(403).json({ error: "Account changed. Refresh Garage." });
    else next();
  }).catch(next);
});
router.get("/", async (req, res) => {
  const user = (await identity(req, true))!;
  const bikes = await inAccount(user.id, c => garageOverview(c, user.id));
  res.json(GetGarageResponse.parse({ owner_id: user.id, bikes }));
});
router.post("/:id/service", async (req, res) => {
  const user = (await identity(req, true))!;
  const input = MarkGarageServiceBody.parse(req.body);
  const { id } = MarkGarageServiceParams.parse(req.params);
  const result = await inAccount(user.id, async c => {
    if (!(await c.query("SELECT id FROM motorcycles WHERE id=$1 AND created_by_id=$2 FOR UPDATE", [id, user.id])).rowCount)
      throw Object.assign(new Error("Motorcycle not found in your garage."), { status: 404 });
    await requireBikeAccess(c, user.id, id);
    const bike = (await garageMileage(c, user.id)).find(b => b.id === id);
    if (!bike) throw Object.assign(new Error("Motorcycle not found in your garage."), { status: 404 });
    if (bike[input.service].cycle !== input.expected_cycle)
      throw Object.assign(new Error("This service was already updated. Refresh Garage before marking another service."), { status: 409 });
    const field = input.service === "oil" ? "oil_change_mi" : "tire_change_mi";
    await c.query(`UPDATE motorcycles SET ${field}=$3,${input.service}_service_cycle=$4,updated_date=clock_timestamp()
      WHERE id=$1 AND created_by_id=$2`, [id, user.id, bike.tracked_mi, randomUUID()]);
    await cancelServiceAlerts(c, user.id, id, input.service);
    return (await garageMileage(c, user.id)).find(b => b.id === id)!;
  });
  res.json(MarkGarageServiceResponse.parse(result));
});
export default router;
