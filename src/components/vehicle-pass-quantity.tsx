"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Field, Alert } from "@/components/ui";
import { ensureVehiclePassesAction } from "@/app/actions/portal";
import { MAX_VEHICLE_PASSES, type VehiclePassType, validVehiclePassQuantity } from "@/lib/vehicle-passes";

export function VehiclePassQuantity({ type, currentCount }: { type: VehiclePassType; currentCount: number }) {
  const router = useRouter();
  const [total, setTotal] = useState(String(Math.min(MAX_VEHICLE_PASSES, currentCount + 1)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [resultCount, setResultCount] = useState(currentCount);
  const active = useRef(false);
  const count = Math.max(currentCount, resultCount);
  const target = Number(total);
  async function create() {
    if (active.current || !validVehiclePassQuantity(target) || target <= count) return;
    active.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await ensureVehiclePassesAction(type, target);
      if (!res.ok) { setError(res.error); return; }
      setResultCount(res.data.count);
      setTotal(String(Math.min(MAX_VEHICLE_PASSES, res.data.count + 1)));
      router.refresh();
    } catch {
      setError("Could not confirm creation. Refresh your pass list before retrying.");
    } finally {
      active.current = false;
      setBusy(false);
    }
  }
  return <section className="mb-4 space-y-3 rounded border border-line bg-white p-4">
    <h2 className="text-base font-bold">Number of Vehicles / Trips</h2>
    <p className="text-sm text-steel">Choose the total number of passes you need. Each pass has its own vehicle details, materials, approval and QR. Existing passes will not be changed or deleted.</p>
    <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); void create(); }}>
      <Field label="Total passes required" htmlFor="vehicle-pass-total">
        <Input id="vehicle-pass-total" type="number" min={Math.min(MAX_VEHICLE_PASSES, count + 1)} max={MAX_VEHICLE_PASSES} step={1} value={total} disabled={busy || count >= MAX_VEHICLE_PASSES} onChange={e => setTotal(e.target.value)} />
      </Field>
      <Button type="submit" disabled={busy || !validVehiclePassQuantity(target) || target <= count}>{busy ? "Creating…" : target > count && validVehiclePassQuantity(target) ? `Create ${target - count} new pass${target - count === 1 ? "" : "es"}` : "Create passes"}</Button>
    </form>
    <p className="text-xs font-semibold text-steel">{count} pass{count === 1 ? "" : "es"} created · Fill and submit each pass separately. Maximum {MAX_VEHICLE_PASSES} per type.</p>
    {error ? <Alert tone="bad">{error}</Alert> : null}
  </section>;
}
