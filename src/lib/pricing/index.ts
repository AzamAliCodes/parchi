import "server-only";

import data from "@/data/janaushadhi.json";
import { PriceTableSchema } from "@/domain/schemas";
import type { PriceTable } from "@/domain/types";

export const priceTable: PriceTable = Object.freeze(PriceTableSchema.parse(data));
