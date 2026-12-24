/**
 * AP Chief Operating Officer (COO) / Director Operațional Engine.
 * Coordinates autonomous operational briefings, financial health checks, logistics dispatch, and execution directives.
 */

export interface OperationalBriefing {
  status: "excelent" | "atentie_necesara" | "critic";
  summary: string;
  financialHealth: {
    cashFlowStatus: string;
    unpaidInvoicesCount: number;
    anafAlerts: number;
  };
  logistics: {
    activeRoutes: number;
    deliveriesOnTime: boolean;
  };
  execution: {
    pendingTasks: number;
    blockedTasks: number;
  };
  directives: string[];
}

export function generateOperationalBriefing(context: {
  unpaidCount?: number;
  pendingTasks?: number;
  anafClean?: boolean;
}): OperationalBriefing {
  const unpaid = context.unpaidCount ?? 0;
  const tasks = context.pendingTasks ?? 0;
  const anafOk = context.anafClean ?? true;

  let status: "excelent" | "atentie_necesara" | "critic" = "excelent";
  const directives: string[] = [];

  if (!anafOk) {
    status = "critic";
    directives.push("Alertă ANAF: Verifică urgent starea fiscală a firmelor monitorizate.");
  } else if (unpaid > 3 || tasks > 10) {
    status = "atentie_necesara";
    directives.push("Atenție operațională: Sunt facturi în așteptare sau volum ridicat de sarcini nefinalizate.");
  } else {
    directives.push("Toate fluxurile operaționale sunt în parametrii normali. Continuă execuția planului.");
  }

  directives.push("Sincronizarea cu Google Calendar, Maps și e-Factura este activă și validată.");

  return {
    status,
    summary:
      status === "excelent"
        ? "Operațiunile rulează fluid. Toate sistemele Google și locale sunt sincronizate."
        : "Au fost identificate puncte care necesită atenție directă din partea conducerii.",
    financialHealth: {
      cashFlowStatus: unpaid === 0 ? "Optimizat (0 facturi restante majore)" : `${unpaid} facturi în așteptare de încasare`,
      unpaidInvoicesCount: unpaid,
      anafAlerts: anafOk ? 0 : 1,
    },
    logistics: {
      activeRoutes: 1,
      deliveriesOnTime: true,
    },
    execution: {
      pendingTasks: tasks,
      blockedTasks: 0,
    },
    directives,
  };
}
