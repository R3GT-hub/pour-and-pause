const fs = require('fs'), path = require('path'), crypto = require('crypto');
const categories = ['Ingredients','Packaging','Utilities','Rent','Equipment','Salaries','Transport','Maintenance','Marketing','Other'];
const paymentMethods = ['Cash','UPI','Card','Bank transfer','Other'];
class ExpenseError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
function cleanExpense(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new ExpenseError('Please provide expense details.');
  const text = (key, max, required = false) => {
    const v = typeof b[key] === 'string' ? b[key].trim() : '';
    if (required && !v) throw new ExpenseError(key === 'person' ? 'Enter your name.' : 'Enter what the expense was for.');
    if (v.length > max) throw new ExpenseError('Please shorten ' + key + ' to ' + max + ' characters.');
    return v;
  };
  const title = text('title',100,true), person = text('person',60,true);
  const amount = String(b.amount ?? '');
  if (!/^(0|[1-9]\d{0,7})(\.\d{1,2})?$/.test(amount)) throw new ExpenseError('Enter an amount with at most two decimal places.');
  const [rupees, fraction=''] = amount.split('.');
  const amountPaise = Number(rupees) * 100 + Number(fraction.padEnd(2,'0'));
  if (amountPaise < 1 || amountPaise > 1000000000) throw new ExpenseError('Amount must be between ₹0.01 and ₹1,00,00,000.');
  const date = String(b.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date+'T00:00:00Z')) || new Date(date+'T00:00:00Z').toISOString().slice(0,10) !== date) throw new ExpenseError('Enter a valid expense date.');
  if (!categories.includes(b.category)) throw new ExpenseError('Choose an expense category.');
  if (!paymentMethods.includes(b.method)) throw new ExpenseError('Choose a payment method.');
  return {title,person,amountPaise,date,category:b.category,method:b.method,vendor:text('vendor',100),reference:text('reference',100),notes:text('notes',500)};
}
function createExpenseStore(dir) {
  const file = path.join(dir,'expenses.json');
  let entries = [];
  try { entries = JSON.parse(fs.readFileSync(file,'utf8')); if (!Array.isArray(entries)) throw new Error('Expected an expense list.'); }
  catch (e) { if (e.code !== 'ENOENT') throw new Error('Cannot read expenses.json; restore the data file before restarting.'); }
  const commit = next => { const tmp=file+'.tmp'; fs.writeFileSync(tmp,JSON.stringify(next)); fs.renameSync(tmp,file); entries=next; };
  const find = id => { const e=entries.find(x=>x.id===id); if (!e) throw new ExpenseError('Expense not found.',404); return e; };
  return {
    list: () => entries.map(({requestId,...e}) => e),
    add(b) {
      const data=cleanExpense(b),requestId=String(b.requestId || '');
      if (!/^[a-zA-Z0-9-]{16,80}$/.test(requestId)) throw new ExpenseError('Please refresh the page and try again.');
      const previous=entries.find(x=>x.requestId===requestId);
      if (previous) {
        if (Object.keys(data).some(k=>data[k]!==previous[k])) throw new ExpenseError('This save request was already used. Refresh the page before adding a different expense.',409);
        return previous;
      }
      const now=Date.now(),entry={id:crypto.randomBytes(12).toString('hex'),...data,requestId,revision:1,createdAt:now,updatedAt:now};
      commit([...entries,entry]); return entry;
    },
    update(id,b) {
      const data=cleanExpense(b),old=find(id);
      if (b.revision !== old.revision) throw new ExpenseError('Someone changed this expense. Reload the list and review it before editing again.',409);
      const entry={...old,...data,revision:old.revision+1,updatedAt:Date.now()};
      commit(entries.map(x=>x.id===id?entry:x)); return entry;
    },
    remove(id,revision) {
      const old=find(id);
      if (revision !== old.revision) throw new ExpenseError('Someone changed this expense. Reload the list before deleting it.',409);
      commit(entries.filter(x=>x.id!==id));
    }
  };
}
module.exports={createExpenseStore,cleanExpense,ExpenseError,categories,paymentMethods};
