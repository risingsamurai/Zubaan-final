// shared/tools.ts — Single source of truth for tools generated from Action Registry & Modules

import { z } from 'zod';
import { MODULE_REGISTRY } from './modules.js';
import { getAllGlobalActions } from './globalActions.js';
import { SCREEN_ACTIONS } from './screenActions.js';
import { getPressableActions } from './uiPress.js';

export type ToolKind = 'navigate' | 'ui' | 'read' | 'write' | 'session';

export interface ToolDefinition {
  name: string;
  description: string;
  kind: ToolKind;
  consequential: boolean;
  parameters: {
    type: 'object';
    properties: Record<string, { type: string; description: string; enum?: string[] }>;
    required?: string[];
  };
  actionId?: string;
}

/**
 * Built-in domain tools for Zubaan AI Brain
 */
export const CORE_TOOLS: ToolDefinition[] = [
  // ─── NAVIGATE ───
  {
    name: 'nav_open',
    description: 'Navigate to any module screen (e.g. promise-ledger, chainmind, futuresight, visual-promise, dispute-twin, service-dna, daily-hisaab, settings, checklist, home).',
    kind: 'navigate',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        target: {
          type: 'string',
          description: 'Module id to navigate to',
          // Derived from MODULE_REGISTRY so new modules are reachable automatically
          enum: MODULE_REGISTRY.map((m) => m.id),
        },
      },
      required: ['target'],
    },
    actionId: 'global.home',
  },
  {
    name: 'nav_back',
    description: 'Go back to the previous screen or ledger (wapas jao / peeche jao).',
    kind: 'navigate',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {},
    },
    actionId: 'global.back',
  },
  {
    name: 'nav_screen',
    description: 'Navigate to any module screen or feature (promises, futuresight, kiski-jeb, dependencies, settings, checklist, home).',
    kind: 'navigate',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        screen: {
          type: 'string',
          description: 'Screen or module name',
        },
      },
      required: ['screen'],
    },
    actionId: 'global.home',
  },
  {
    name: 'nav_row',
    description: 'Open a row or detail view by ordinal ("first", "second", "last") or id.',
    kind: 'navigate',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        target: { type: 'string', description: 'Ordinal or row index' },
      },
      required: ['target'],
    },
    actionId: 'promise-ledger.open-row',
  },
  {
    name: 'nav_home',
    description: 'Go to the home page (/) from any screen, also out of the Command Center ("go home", "home par jao", "ghar jao", "main page"). [runs now]',
    kind: 'navigate',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {},
    },
    actionId: 'global.home',
  },
  {
    name: 'payment_record',
    description: 'Record a payment received from a customer.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer name' },
        amount: { type: 'number', description: 'Payment amount received' },
      },
      required: ['customer_name', 'amount'],
    },
    actionId: 'promise-ledger.payment',
  },
  {
    name: 'read_business_query',
    description: 'Answer a shop question from the records. query_type: customer_balance (needs customer_name), order_status (needs customer_name), orders_due (range today|tomorrow|this_week), earnings (money collected; range today|this_week|this_month|all), at_risk_orders, open_disputes, total_receivable.',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        query_type: { type: 'string', description: 'Metric or query type' },
        customer_name: { type: 'string', description: 'Customer name as spoken, for customer_balance and order_status' },
        range: { type: 'string', description: 'today | tomorrow | this_week | this_month | all' },
      },
      required: ['query_type'],
    },
    actionId: 'daily-hisaab.view',
  },
  {
    name: 'ui_search',
    description: 'Search across screens, rows, and records.',
    kind: 'ui',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search term or query' },
      },
      required: ['query'],
    },
    actionId: 'promise-ledger.filter',
  },
  {
    name: 'order_open',
    description: 'Open the plain-language detail screen of a specific customer commitment/order by customer name, order id, or ordinal (pehla / latest).',
    kind: 'navigate',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer name (e.g. "Amit ji", "Sharma ji")' },
        order_id: { type: 'string', description: 'Order ID if known' },
        ordinal: { type: 'string', description: 'Ordinal like "pehla", "last", "latest"' },
      },
    },
    actionId: 'promise-ledger.open-row',
  },

  // ─── WRITE (Always consequential proposals) ───
  {
    name: 'order_create',
    description: 'Create a new order commitment with customer name, total amount, advance paid, and optional delivery/payment due date.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Name of the customer' },
        total_amount: { type: 'string', description: 'Total price in digits (e.g. 3000)' },
        advance_paid: { type: 'string', description: 'Advance payment received in digits (e.g. 1000)' },
        balance: { type: 'string', description: 'Remaining balance in digits (e.g. 2000)' },
        delivery_date_phrase: { type: 'string', description: 'Spoken delivery date phrase (e.g. "4 din baad", "Friday tak")' },
        payment_due_date_phrase: { type: 'string', description: 'Spoken payment due date phrase' },
        item: { type: 'string', description: 'Item name or description (e.g. "kurta", "suit")' },
      },
      required: ['customer_name', 'total_amount'],
    },
    actionId: 'promise-ledger.new-order',
  },
  {
    name: 'order_record_payment',
    description: 'Record an additional payment received from a customer against an existing order balance.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Name of the customer' },
        amount: { type: 'string', description: 'Payment amount received in digits (e.g. 500)' },
      },
      required: ['customer_name', 'amount'],
    },
    actionId: 'promise-ledger.payment',
  },
  {
    name: 'order_change_date',
    description: 'Change the promised delivery date or payment due date for a customer order.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Name of the customer' },
        date_phrase: { type: 'string', description: 'New date phrase spoken by owner' },
        date_kind: { type: 'string', description: 'Type of date: "delivery" or "payment"', enum: ['delivery', 'payment'] },
      },
      required: ['customer_name', 'date_phrase'],
    },
    actionId: 'promise-ledger.date-change',
  },
  {
    name: 'dependency_add',
    description: 'Link a part or material an order needs (ChainMind), e.g. "Ravi\'s order needs zari fabric from Surat Textiles". Only PROPOSES; read-back + yes.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Name of the part or dependency (e.g. "brake pad", "zipper")' },
        customer_name: { type: 'string', description: 'Customer whose order needs it, if said' },
        expected_date_phrase: { type: 'string', description: 'Expected arrival date phrase' },
        supplier: { type: 'string', description: 'Supplier name if mentioned' },
      },
      required: ['name'],
    },
    actionId: 'chainmind.link-dep',
  },
  {
    name: 'dependency_report_delay',
    description: 'A part or supplier is late ("zari fabric is late by 3 days"). Only PROPOSES; the read-back names the affected orders and their likely dates (code). The days come from the owner\'s words.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Part or item that is delayed' },
        reason: { type: 'string', description: 'Reason for delay' },
      },
      required: ['name'],
    },
    actionId: 'chainmind.report-delay',
  },
  {
    name: 'spec_create',
    description: 'Create a VisualPromise spec for agreed colors, cuts, and finishes.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer name' },
        details: { type: 'string', description: 'Spec details (color, finish, collar, etc.)' },
      },
      required: ['customer_name', 'details'],
    },
    actionId: 'visual-promise.share',
  },
  {
    name: 'dispute_propose',
    description: 'Propose a resolution for a customer dispute in DisputeTwin.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer name' },
        resolution: { type: 'string', description: 'Proposed resolution details' },
      },
      required: ['customer_name', 'resolution'],
    },
    actionId: 'dispute-twin.select-case',
  },
  {
    name: 'dispute_open',
    description: 'Show a customer\'s dispute on the Panch page: the record and both versions side by side, read out neutrally ("Sharma ka vivaad dikhao", "show Sharma\'s dispute"). Never says who is right.',
    kind: 'read',
    consequential: false,
    parameters: { type: 'object', properties: { customer_name: { type: 'string', description: 'Customer name (empty = the newest open dispute)' } } },
    actionId: 'dispute-twin.select-case',
  },
  {
    name: 'dispute_close',
    description: 'Close a customer\'s dispute case ("Sharma ka vivaad band karo"). Only proposes: read-back, then the owner\'s yes. The order record does not change.',
    kind: 'write',
    consequential: true,
    parameters: { type: 'object', properties: { customer_name: { type: 'string', description: 'Customer name' } } },
    actionId: 'dispute-twin.close',
  },
  {
    name: 'panch_start',
    description: 'Call the Panch for a customer\'s dispute ("Sharma ke liye panch bulao", "call the panch for Sharma"): both sides speak in turn and Panch suggests up to 3 options; it never decides. Panch speaks for itself, so say nothing after this tool.',
    kind: 'ui',
    consequential: false,
    parameters: { type: 'object', properties: { customer_name: { type: 'string', description: 'Customer name (empty = the newest open dispute)' } } },
    actionId: 'dispute-twin.propose',
  },
  {
    name: 'interpreter_start',
    description: 'Start the counter interpreter between the owner and a customer who speaks another language ("Tamil customer hai, interpreter shuru karo", "start the interpreter"). The interpreter speaks for itself, so say nothing after this tool.',
    kind: 'navigate',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        // = INTERP_LANGS in shared/interpreter.ts (not imported: interpreter → commandLive → tools would be a cycle)
        customer_language: { type: 'string', description: 'The customer\'s language code, if the owner named it (empty = detect it from the customer\'s words)', enum: ['hi', 'en', 'ta', 'te', 'kn', 'mr', 'bn', 'gu', 'ml', 'pa', 'or'] },
      },
    },
    actionId: 'ek-sauda.start',
  },
  {
    name: 'voice_note_check',
    description: 'The owner has a customer\'s voice note ("check this voice note", "I have a voice note from a customer", "Meena ka voice note hai"). Opens Awaaz Ka Order and points at the file button; the owner taps it. Nothing is saved.',
    kind: 'ui',
    consequential: false,
    parameters: { type: 'object', properties: { customer_hint: { type: 'string', description: 'Who sent it, if the owner said: a name or a phone number' } } },
    actionId: 'awaaz-order.pick',
  },
  {
    name: 'voice_note_answer',
    description: 'The owner answers a question about a voice-note draft (who sent it, the item, the price, each or total, the date). Code reads the owner\'s own words; nothing is saved.',
    kind: 'ui',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        note_id: { type: 'number', description: 'Voice note id (empty = the newest note that needs the owner)' },
        field: { type: 'string', enum: ['customer', 'item', 'price', 'unit', 'date'], description: 'Which question is answered' },
        words: { type: 'string', description: 'The owner\'s words, exactly as said' },
      },
      required: ['field', 'words'],
    },
    actionId: 'awaaz-order.answer',
  },
  {
    name: 'voice_note_propose',
    description: 'Make the draft order from a voice note ("make the order", "order bana do"). Only proposes: read-back, then the owner\'s yes saves it.',
    kind: 'write',
    consequential: true,
    parameters: { type: 'object', properties: { note_id: { type: 'number', description: 'Voice note id (empty = the oldest ready note)' } } },
    actionId: 'awaaz-order.propose',
  },
  {
    name: 'bill_check',
    description: 'Check a supplier bill, quote or notice ("check this bill", "Bill Check", "Bill Jaanch", "yeh bill dekho"). Opens Bill Check with the camera; the owner shows the bill or uploads a photo. Nothing is saved.',
    kind: 'ui',
    consequential: false,
    parameters: { type: 'object', properties: {} },
    actionId: 'bill-check.camera',
  },
  {
    name: 'bill_save',
    description: 'Save the bill that was just checked, with its item rates ("save this bill", "bill save karo"). Only proposes: read-back, then the owner\'s yes saves it.',
    kind: 'write',
    consequential: true,
    parameters: { type: 'object', properties: {} },
    actionId: 'bill-check.save',
  },
  {
    name: 'bill_message_supplier',
    description: 'Prepare a polite WhatsApp message to the supplier listing the differences found in the checked bill ("message the supplier about the difference"). WhatsApp opens only after the owner\'s yes; the owner presses send.',
    kind: 'read',
    consequential: false,
    parameters: { type: 'object', properties: {} },
    actionId: 'bill-check.message',
  },
  {
    name: 'bill_mark_risk',
    description: 'A late delivery on the checked bill makes an order late: mark that order at risk ("mark Meena\'s order at risk"). Only proposes: read-back, then the owner\'s yes.',
    kind: 'write',
    consequential: true,
    parameters: { type: 'object', properties: { customer: { type: 'string', description: 'Whose order, if the owner said' } } },
    actionId: 'bill-check.risk',
  },
  {
    name: 'worker_add',
    description: "Add a worker for Worker Wages (\"add worker Ramesh, phone 98765 43210, speaks Bengali\"). Only proposes: read-back, then the owner's yes.",
    kind: 'write',
    consequential: true,
    parameters: { type: 'object', properties: { name: { type: 'string', description: 'The worker name' }, phone: { type: 'string', description: 'Phone number, if said' }, language: { type: 'string', description: 'The language the worker reads, as said (Bengali, Tamil, Hindi...)' } }, required: ["name"] },
    actionId: 'worker-wages.add',
  },
  {
    name: 'worker_rate_set',
    description: "Set a piece rate (\"blouse stitching is 150 per piece\", \"alteration is 50\", \"Ramesh gets 160 for blouses\"). Only proposes.",
    kind: 'write',
    consequential: true,
    parameters: { type: 'object', properties: { task: { type: 'string', description: 'The task, e.g. blouse stitching' }, rate: { type: 'number', description: 'Rupees per piece, as said' }, worker: { type: 'string', description: 'The worker\'s name as the owner said it' } }, required: ["task","rate"] },
    actionId: 'worker-wages.rate',
  },
  {
    name: 'worker_log_work',
    description: "Log a worker's piece-work (\"Ramesh did 6 blouses and 2 alterations today\"). Code computes the wage from saved rates; an unknown rate is asked first. Only proposes.",
    kind: 'write',
    consequential: true,
    parameters: { type: 'object', properties: { worker: { type: 'string', description: 'The worker\'s name as the owner said it' }, work: { type: 'string', description: 'What was done, exactly as said, e.g. 6 blouses and 2 alterations (code reads the counts)' }, date: { type: 'string', description: 'today / yesterday / YYYY-MM-DD' } }, required: ["worker"] },
    actionId: 'worker-wages.work',
  },
  {
    name: 'worker_advance',
    description: "Record an advance given to a worker (\"gave Ramesh 500 advance\"). Only proposes.",
    kind: 'write',
    consequential: true,
    parameters: { type: 'object', properties: { worker: { type: 'string', description: 'The worker\'s name as the owner said it' }, amount: { type: 'number', description: 'Rupees, as said' }, date: { type: 'string', description: 'today / yesterday / YYYY-MM-DD' } }, required: ["worker","amount"] },
    actionId: 'worker-wages.advance',
  },
  {
    name: 'worker_owed',
    description: "How much the owner owes a worker this week (\"what do I owe Ramesh this week?\"). Code computes work − advances − payments. Nothing is saved.",
    kind: 'read',
    consequential: false,
    parameters: { type: 'object', properties: { worker: { type: 'string', description: 'The worker\'s name as the owner said it' } }, required: ["worker"] },
    actionId: 'worker-wages.owed',
  },
  {
    name: 'worker_settle',
    description: "Pay a worker what is owed for this week (\"settle Ramesh's week\"). Code computes the amount. Only proposes.",
    kind: 'write',
    consequential: true,
    parameters: { type: 'object', properties: { worker: { type: 'string', description: 'The worker\'s name as the owner said it' } }, required: ["worker"] },
    actionId: 'worker-wages.settle',
  },
  {
    name: 'worker_correct',
    description: "Correct a worker's count for a day (\"Ramesh did 5 blouses on Monday, not 6\"). Saved as a new correcting entry, never an edit. Only proposes.",
    kind: 'write',
    consequential: true,
    parameters: { type: 'object', properties: { worker: { type: 'string', description: 'The worker\'s name as the owner said it' }, task: { type: 'string', description: 'The task' }, quantity: { type: 'number', description: 'The right count' }, date: { type: 'string', description: 'today / yesterday / YYYY-MM-DD' } }, required: ["worker","task","quantity"] },
    actionId: 'worker-wages.correct',
  },
  {
    name: 'worker_send_link',
    description: "Send a worker their week to confirm (\"send Ramesh his week\"). Prepares the link message; WhatsApp opens only after the owner's yes.",
    kind: 'read',
    consequential: false,
    parameters: { type: 'object', properties: { worker: { type: 'string', description: 'The worker\'s name as the owner said it' } }, required: ["worker"] },
    actionId: 'worker-wages.link',
  },
  {
    name: 'smart_cut',
    description: 'Smart Cut: draft a full-size starting pattern (blouse or kurta) from the measurements the owner says, lay the pieces on the cloth width and tell how much cloth to buy ("smart cut kholo", "is blouse ka pattern banao, chhati 34 kamar 30", "kitna kapda lagega", "44 inch kapde mein kurta"). Inches. Code computes every figure; missing sizes use usual sizes and are named. Read-only.',
    kind: 'read',
    consequential: false,
    parameters: { type: 'object', properties: {
      garment: { type: 'string', enum: ['blouse', 'kurta'], description: 'Which garment' },
      bust: { type: 'number', description: 'Bust / chest round, inches' }, waist: { type: 'number', description: 'Waist round, inches' }, hip: { type: 'number', description: 'Hip round, inches (kurta)' },
      shoulder: { type: 'number', description: 'Shoulder width, inches' }, length: { type: 'number', description: 'Garment length, inches' }, armhole: { type: 'number', description: 'Armhole round, inches' },
      sleeve_length: { type: 'number', description: 'Sleeve length, inches (0 = sleeveless)' }, sleeve_round: { type: 'number', description: 'Sleeve round at the upper arm, inches' },
      front_neck: { type: 'number', description: 'Front neck depth, inches' }, back_neck: { type: 'number', description: 'Back neck depth, inches' },
      cloth_width: { type: 'number', description: 'Cloth width in inches (36, 44, 58)' }, rate_per_metre: { type: 'number', description: 'Cloth price per metre in rupees, if said' },
      usual_metres: { type: 'number', description: 'How many metres the owner usually buys for this, if said' },
    } },
    actionId: 'smart-cut.plan',
  },
  {
    name: 'design_lock',
    description: 'Design Lock: draw the design the customer describes as a front-and-back sketch ("design lock karo", "boat neck, puff sleeves, back mein deep U, dori", "sleeves full karo"). A later sentence changes only what it names. Pass the design words exactly as said. Read-only (a draft on screen).',
    kind: 'ui',
    consequential: false,
    parameters: { type: 'object', properties: {
      design: { type: 'string', description: 'The design words exactly as said' },
      customer: { type: 'string', description: 'Customer name if said' },
      fresh: { type: 'boolean', description: 'true = start a new design instead of changing the current one' },
    } },
    actionId: 'design-lock.draw',
  },
  {
    name: 'design_lock_send',
    description: 'Send the design sketch on screen to the customer to approve on their phone ("customer ko design bhejo", "send the design to Sharma ji for approval"). Only proposes: the link is made after the owner\'s yes; WhatsApp opens only on the owner\'s tap.',
    kind: 'write',
    consequential: true,
    parameters: { type: 'object', properties: { customer: { type: 'string', description: 'Customer name, if said' } } },
    actionId: 'design-lock.send',
  },
  {
    name: 'picture_bill',
    description: 'Picture Bill: show an order\'s bill in pictures (items, notes and coins, nights to wait) that reads itself aloud in the customer\'s language, for customers who cannot read ("picture bill dikhao", "Sharma ji ka picture bill"). Read-only.',
    kind: 'read',
    consequential: false,
    parameters: { type: 'object', properties: { customer: { type: 'string', description: 'Customer name, if said; else the open or latest order' } } },
    actionId: 'picture-bill.show',
  },
  {
    name: 'access_mode',
    description: 'Turn an access mode on or off on this device: blindfold (everything read aloud, notes recognised, change worked out), deaf (big captions, typed replies spoken, flashing alerts), signspeak (hand signs spoken aloud), headcontrol (move the pointer with the head, blink to tap, smile for yes), notext (pictures and voice only). Also "menu" to open the Access screen. ("blindfold mode chalu karo", "deaf mode band karo", "access kholo").',
    kind: 'ui',
    consequential: false,
    parameters: { type: 'object', properties: {
      mode: { type: 'string', enum: ['blindfold', 'deaf', 'signspeak', 'headcontrol', 'notext', 'menu'], description: 'Which mode' },
      on: { type: 'boolean', description: 'true = turn on, false = turn off' },
    }, required: ['mode'] },
    actionId: 'access.mode',
  },
  {
    name: 'note_check',
    description: 'Blindfold Mode: open the camera to say which currency note the owner is holding ("yeh kaunsa note hai", "which note is this", "note pehchano"). Read-only; no image is kept.',
    kind: 'ui',
    consequential: false,
    parameters: { type: 'object', properties: {} },
    actionId: 'blindfold.note',
  },
  {
    name: 'change_calc',
    description: 'Work out the change to give back, as notes and coins ("500 diye, bill 365, kitna wapas", "customer gave 2000 for 1450"). Code computes it. Read-only.',
    kind: 'read',
    consequential: false,
    parameters: { type: 'object', properties: { price: { type: 'number', description: 'The bill amount, rupees' }, paid: { type: 'number', description: 'What the customer handed over, rupees' } }, required: ['price', 'paid'] },
    actionId: 'blindfold.change',
  },
  {
    name: 'show_qr',
    description: 'Show the scan-to-confirm QR code of the latest customer link, or of the open order ("show the QR", "QR dikhao", "QR code dikhao"). The customer scans it and says yes on their own phone. Read-only; makes no new link.',
    kind: 'ui',
    consequential: false,
    parameters: { type: 'object', properties: {} },
    actionId: 'qr.show',
  },
  {
    name: 'get_updates',
    description: 'Give the owner today\'s short update, only when asked ("what are the updates", "any updates", "kya update hai", "aaj ka update", "ಏನು ಅಪ್‌ಡೇಟ್", "என்ன அப்டேட்"): at most 5 items picked by code (overdue payments, orders due today or tomorrow, orders at risk, confirmations waiting, voice notes or bills waiting), or "Everything is okay." Read-only.',
    kind: 'read',
    consequential: false,
    parameters: { type: 'object', properties: {} },
    actionId: 'updates.show',
  },
  {
    name: 'records_open',
    description: 'Open Records, the main database of the whole shop ("open database", "database kholo", "records dikhao", "show pending orders", "overdue orders", "this month\'s payments", "Ravi ke saare orders", "sort by amount"). Read-only; runs straight away.',
    kind: 'navigate',
    consequential: false,
    parameters: { type: 'object', properties: {
      tab: { type: 'string', enum: ['orders', 'payments', 'customers', 'suppliers', 'workers', 'activity'], description: 'Which table' },
      status: { type: 'string', enum: ['pending', 'due_soon', 'overdue', 'completed', 'cancelled', 'disputed', 'open'], description: 'Order status filter (open = pending + due soon + overdue)' },
      period: { type: 'string', enum: ['today', 'week', 'month', 'year', 'all'], description: 'Time range said by the owner (this week = week, this month = month); empty = all' },
      q: { type: 'string', description: 'Search words: a customer name, order id, item or phone' },
      sort: { type: 'string', enum: ['amount', 'date', 'balance', 'name'], description: 'Sort order, if asked' },
    } },
    actionId: 'records.open',
  },
  {
    name: 'records_ask',
    description: 'Answer a question about the shop\'s money or orders from Records ("how much did I earn this month", "kitna paisa baaki hai", "how much did I spend this week", "who owes the most", "how many orders are pending"). Code computes the answer from the records. Read-only.',
    kind: 'read',
    consequential: false,
    parameters: { type: 'object', properties: {
      question: { type: 'string', enum: ['earned', 'to_collect', 'overdue', 'spent', 'net', 'pending_orders', 'top_debtor', 'orders'], description: 'What is asked' },
      period: { type: 'string', enum: ['today', 'week', 'month', 'year', 'all'], description: 'Time range said by the owner (this week = week, this month = month); empty = all' },
    }, required: ['question'] },
    actionId: 'records.ask',
  },
  {
    name: 'records_export',
    description: 'Download the current Records view ("export this", "CSV download karo"; "export to Word" / "Word mein export karo" → format word). Read-only.',
    kind: 'ui',
    consequential: false,
    parameters: { type: 'object', properties: { format: { type: 'string', enum: ['csv', 'word'], description: 'csv (default) or word' } } },
    actionId: 'records.export',
  },
  {
    name: 'service_add_record',
    description: 'Add a vehicle or machine repair record to ServiceDNA.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer or asset owner name' },
        service_details: { type: 'string', description: 'Repairs or service performed' },
        amount: { type: 'string', description: 'Service cost in digits' },
      },
      required: ['customer_name', 'service_details'],
    },
    actionId: 'service-dna.search',
  },
  {
    name: 'send_to_customer',
    description: 'Prepare a WhatsApp message for one order (code-made text with the customer link) and show a preview. Speak the say line (it asks the owner); the owner\'s yes or no goes to report_owner_reply. The owner presses send in WhatsApp; nothing is sent by the app.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer name to send link to' },
        channel: { type: 'string', description: 'Channel (whatsapp or sms)', enum: ['whatsapp', 'sms'] },
      },
      required: ['customer_name'],
    },
    actionId: 'promise-ledger.send-link',
  },

  {
    name: 'customer_save_phone',
    description: 'Save the customer phone number the owner just said (only PROPOSES; the digits are read from the owner\'s own words by code; the owner says yes to save).',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer whose number it is' },
      },
      required: ['customer_name'],
    },
    actionId: 'promise-ledger.send-link',
  },

  // ─── READ (Business queries answered from DB by code) ───
  {
    name: 'read_order_lookup',
    description: 'Look up an order and its current status, total, advance, balance, and dates.',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer name' },
      },
    },
    actionId: 'promise-ledger.history',
  },
  {
    name: 'read_balance_summary',
    description: 'Query total pending balance, receivables, or amount to collect.',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer name if querying a specific customer' },
      },
    },
    actionId: 'daily-hisaab.view',
  },
  {
    name: 'read_due_this_week',
    description: 'Which orders are due this week, with names, amounts and dates, and their total (also: which orders make up the amount due). Data from the shop records.',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {},
    },
    actionId: 'promise-ledger.filter',
  },
  {
    name: 'search_by_meaning',
    description: 'Find orders by meaning when the owner describes them loosely ("the blue kurta one", "Sharmaji ka silk wala"). Returns up to 5 orders marked strong or possible. It only finds; it never changes anything.',
    kind: 'read',
    consequential: false,
    parameters: { type: 'object', properties: { query: { type: 'string', description: 'The owner\'s words describing the order or customer.' } }, required: ['query'] },
  },
  {
    name: 'resolve_reference',
    description: 'Turn a spoken customer name into one customer (exact, transliteration, spelling, the owner\'s nicknames, then meaning). If two are close it returns candidates: then ask the owner which one. It only finds.',
    kind: 'read',
    consequential: false,
    parameters: { type: 'object', properties: { name: { type: 'string', description: 'The name as the owner said it.' } }, required: ['name'] },
  },
  {
    name: 'memory_list',
    description: 'Say what Zubaan remembers about the shop or one customer (nicknames, usual items, habits, notes). It only reads.',
    kind: 'read',
    consequential: false,
    parameters: { type: 'object', properties: { subject: { type: 'string', description: 'A customer name, or empty for everything.' } } },
  },
  {
    name: 'memory_remember',
    description: 'The owner asks to remember something ("yaad rakho Sharma ji ko slim collar pasand hai"). Only PROPOSES: it is read back and saved after the owner says yes. kind customer_alias|usual_item|habit|preference|note. Never put amounts or dates here.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['customer_alias', 'usual_item', 'habit', 'preference', 'note'], description: 'What sort of memory.' },
        subject: { type: 'string', description: 'Who or what it is about (a customer name, or "shop").' },
        value: { type: 'string', description: 'What to remember, in the owner\'s words.' },
      },
      required: ['subject', 'value'],
    },
  },
  {
    name: 'memory_forget',
    description: 'The owner asks to forget a memory ("Gupta ji wali baat bhool jao"). Only PROPOSES: removed after the owner says yes.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        subject: { type: 'string', description: 'Who or what the memory is about.' },
        value: { type: 'string', description: 'Words from the memory, if the owner said them.' },
      },
      required: ['subject'],
    },
  },
  {
    name: 'show_visual',
    description: 'Draw a small chart or card in the Command Center from the database: kind bar|timeline|list|card|compare, topic balances|due_dates|risk|parts|customer. Use customer_name for a card, and customer_name plus other_name for compare. Every number and date is filled in by code.',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['bar', 'timeline', 'list', 'card', 'compare'], description: 'How to draw it.' },
        topic: { type: 'string', enum: ['balances', 'due_dates', 'risk', 'parts', 'customer'], description: 'What to show.' },
        customer_name: { type: 'string', description: 'A customer name (card, compare).' },
        other_name: { type: 'string', description: 'The second customer (compare).' },
      },
      required: ['topic'],
    },
  },
  {
    name: 'read_risk_list',
    description: 'Which orders may be late and why (FutureSight): names, due dates, likely dates, reasons. With customer_name: is that one order at risk.',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Only this customer\'s order ("is Meena\'s order at risk")' },
      },
    },
    actionId: 'futuresight.notify',
  },
  {
    name: 'read_blocked_orders',
    description: 'Query orders that are blocked by missing or delayed parts in ChainMind.',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {},
    },
    actionId: 'chainmind.report-delay',
  },
  {
    name: 'read_daily_hisaab',
    description: 'Today\'s money: collected today, still to collect, new orders and payments today.',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Date to query hisaab for' },
      },
    },
    actionId: 'daily-hisaab.view',
  },
  {
    name: 'read_latest_customer_clip',
    description: 'Query and play the recorded voice consent clip of a customer (e.g. "Sharma ji ne kya bola tha").',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer name' },
      },
      required: ['customer_name'],
    },
    actionId: 'promise-ledger.replay',
  },
  {
    name: 'read_order_history',
    description: 'Fetch the audit timeline of events and hash chain versions for an order.',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer name' },
      },
    },
    actionId: 'promise-ledger.history',
  },

  // ─── UI CONTROLS ───
  {
    name: 'ui_scroll',
    description: 'Scroll the panel or page in front: down or up (about 80% of the visible height), or jump to the top or the bottom.',
    kind: 'ui',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        direction: { type: 'string', description: 'Scroll direction', enum: ['up', 'down', 'top', 'bottom'] },
      },
      required: ['direction'],
    },
    actionId: 'global.scroll-down',
  },
  {
    name: 'ui_copy_link',
    description: 'Copy the customer guest link for the current order to clipboard.',
    kind: 'ui',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {},
    },
    actionId: 'promise-ledger.copy-link',
  },
  {
    name: 'ui_open_whatsapp',
    description: 'Open WhatsApp with the customer link prefilled.',
    kind: 'ui',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer name' },
      },
    },
    actionId: 'promise-ledger.whatsapp',
  },
  {
    name: 'ui_verify_record',
    description: 'Run cryptographic hash verification on the selected commitment.',
    kind: 'ui',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {},
    },
    actionId: 'promise-ledger.verify',
  },
  {
    name: 'ui_play_voice',
    description: 'Play the customer recorded consent voice audio clip.',
    kind: 'ui',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {},
    },
    actionId: 'promise-ledger.play-voice',
  },
  {
    name: 'settings_change_brain_mode',
    description: 'Change the controller brain mode (ai, classic, auto).',
    kind: 'ui',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        mode: { type: 'string', description: 'Target brain mode', enum: ['ai', 'classic', 'auto'] },
      },
      required: ['mode'],
    },
    actionId: 'settings.brain-mode',
  },
  {
    name: 'settings_change_language',
    description: 'Change active language of Zubaan (e.g. hi-IN, kn-IN, mr-IN, en-IN).',
    kind: 'ui',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        language: { type: 'string', description: 'Language code or locale' },
      },
      required: ['language'],
    },
    actionId: 'global.lang',
  },

  // ─── SESSION ───
  {
    name: 'session_stop',
    description: 'End the current voice session (band karo).',
    kind: 'session',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        reason: { type: 'string', description: 'Optional reason for stopping' },
      },
    },
    actionId: 'global.stop',
  },
  {
    name: 'session_help',
    description: 'Show suggestions and help for what the user can say.',
    kind: 'session',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {},
    },
    actionId: 'global.help',
  },
  {
    name: 'session_undo',
    description: 'Undo the last proposal or navigation action.',
    kind: 'session',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {},
    },
    actionId: 'global.undo',
  },

  // ─── BAATCHEET SLIP READ TOOLS ───
  {
    name: 'get_slip',
    description: 'Get the Baatcheet slip for an order: every owner statement and customer reply with timestamps. order_ref may be a name, id, or "selected"/"uska"/"isme".',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        order_ref: { type: 'string', description: 'Customer name, order id, or pronoun/selected reference' },
      },
    },
  },
  {
    name: 'get_slip_summary',
    description: 'Spoken summary of what happened in an order\'s slip ("is slip mein kya hua").',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        order_ref: { type: 'string', description: 'Customer name, order id, or pronoun/selected reference' },
      },
    },
  },
  {
    name: 'latest_customer_reply',
    description: 'Read the latest customer reply on an order\'s slip ("customer ne kya jawab diya").',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        order_ref: { type: 'string', description: 'Customer name, order id, or pronoun/selected reference' },
      },
    },
  },
  {
    name: 'slip_play_clip',
    description: 'Play a recording on an order\'s Baatcheet slip: the customer\'s reply ("play Meena\'s reply", "Meena ne kya bola, sunao") or the owner\'s own statement of the order (who: owner). Opens the slip and plays it; code picks the clip.',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        order_ref: { type: 'string', description: 'Customer name, order id, or pronoun/selected reference' },
        who: { type: 'string', enum: ['customer', 'owner'], description: 'customer = the customer\'s reply (default); owner = what the owner said when the order was made' },
      },
    },
  },
  {
    name: 'list_slips',
    description: 'List all Baatcheet slips (one per order) with last message.',
    kind: 'read',
    consequential: false,
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'search_slips',
    description: 'Search slips across Hindi, English and original text plus customer name and item ("Sharma ji ne kya kaha tha").',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search words' },
      },
      required: ['query'],
    },
  },
  {
    name: 'open_slip',
    description: 'Open the Baatcheet slip screen for an order by customer name or reference.',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        order_ref: { type: 'string', description: 'Customer name, order id, or pronoun/selected reference' },
      },
    },
  },
];

/**
 * ui_press: press any safe on-screen control by its Action Registry id.
 * The enum is generated from the registry (see uiPress.ts), so every new
 * non-consequential control becomes voice-reachable through the AI brain.
 */
export function buildUiPressTool(): ToolDefinition {
  const actions = getPressableActions();
  return {
    name: 'ui_press',
    description:
      'Press an on-screen control that only shows, opens, filters or plays something (never saves). ' +
      'Controls: ' + actions.map((a) => `${a.id} = ${a.labels.en}`).join('; '),
    kind: 'ui',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        control: { type: 'string', description: 'Action Registry id of the control', enum: actions.map((a) => a.id) },
      },
      required: ['control'],
    },
  };
}

/**
 * Generate full tool registry derived from Action Registry and Module Registry.
 */
export class ToolRegistry {
  private tools = new Map<string, ToolDefinition>();

  constructor() {
    this.registerMany(CORE_TOOLS);
    this.register(buildUiPressTool());
  }

  register(tool: ToolDefinition): void {
    this.tools.set(tool.name, tool);
  }

  registerMany(tools: ToolDefinition[]): void {
    for (const t of tools) this.tools.set(t.name, t);
  }

  get(name: string): ToolDefinition | undefined {
    return this.tools.get(name);
  }

  getAll(): ToolDefinition[] {
    return Array.from(this.tools.values());
  }

  /**
   * Filter relevant tools for a context pack to keep token count minimal (Section 5)
   */
  getFiltered(currentScreen: string, transcriptWords: string[]): ToolDefinition[] {
    const relevant = new Map<string, ToolDefinition>();

    // Always include global navigation and session tools
    for (const t of this.tools.values()) {
      if (t.kind === 'session' || t.name === 'nav_open' || t.name === 'nav_back') {
        relevant.set(t.name, t);
      }
    }

    // Include tools for current screen
    for (const t of this.tools.values()) {
      if (t.actionId?.startsWith(currentScreen)) {
        relevant.set(t.name, t);
      }
    }

    // Always include primary write tools (orders, payments, dependencies)
    const alwaysWrite = ['order_create', 'order_record_payment', 'order_open', 'dependency_add', 'read_balance_summary', 'read_daily_hisaab',
      'get_slip', 'get_slip_summary', 'latest_customer_reply', 'list_slips', 'search_slips', 'open_slip', 'slip_play_clip'];
    for (const name of alwaysWrite) {
      const t = this.tools.get(name);
      if (t) relevant.set(name, t);
    }

    // Fuzzy match against transcript words
    const lowerWords = transcriptWords.map((w) => w.toLowerCase());
    for (const t of this.tools.values()) {
      const descLower = (t.name + ' ' + t.description).toLowerCase();
      for (const w of lowerWords) {
        if (w.length > 2 && descLower.includes(w)) {
          relevant.set(t.name, t);
          break;
        }
      }
    }

    return Array.from(relevant.values());
  }
}

export const toolRegistry = new ToolRegistry();
