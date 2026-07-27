import { handlers } from "@/lib/auth";

// The ONLY route handler in the app (ARCHITECTURE.md §13). Everything else is
// Server Actions.
export const { GET, POST } = handlers;
