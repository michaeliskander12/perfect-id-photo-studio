import { queryOptions } from "@tanstack/react-query";
import { Lightbulb, PersonStanding, ScanFace, Wallpaper } from "lucide-react";
import { getPublicSettings } from "./orders.functions";

export const settingsQuery = queryOptions({
  queryKey: ["settings"],
  queryFn: () => getPublicSettings(),
  staleTime: 60_000,
});

export const TIPS = [
  { icon: Wallpaper, title: "خلفية واضحة", text: "قف أمام حائط سادة بلا زحمة خلفك." },
  { icon: Lightbulb, title: "إضاءة متوسطة", text: "ضوء هادئ على الوجه، لا ساطع جدًا ولا خافت." },
  { icon: ScanFace, title: "الوجه داخل الإطار", text: "انظر للكاميرا مباشرة وضع وجهك داخل الشكل البيضاوي." },
  { icon: PersonStanding, title: "كتفان مستقيمان", text: "بدون نظارة شمس أو قبعة، والموبايل في مستوى العين." },
];
