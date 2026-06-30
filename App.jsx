import { useMemo, useState } from "react";

const initialPeople = ["В", "М", "А"];

function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function money(value) {
  return `${roundMoney(value).toLocaleString("ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })} ₽`;
}

function getShares(expense) {
  if (!expense.participants.length) return [];

  if (expense.mode === "exact") {
    return expense.participants.map((p) => ({
      name: p.name,
      amount: Number(p.amount) || 0
    }));
  }

  const part = expense.amount / expense.participants.length;
  return expense.participants.map((p) => ({ name: p.name, amount: part }));
}

function simplifyDirect(direct) {
  const pairs = {};

  Object.entries(direct).forEach(([key, amount]) => {
    const [from, to] = key.split("|||");
    const sorted = [from, to].sort();
    const pairKey = `${sorted[0]}|||${sorted[1]}`;
    const sign = from === sorted[0] ? 1 : -1;
    pairs[pairKey] = (pairs[pairKey] || 0) + sign * amount;
  });

  return Object.entries(pairs)
    .map(([key, net]) => {
      const [a, b] = key.split("|||");
      const amount = roundMoney(Math.abs(net));
      if (amount < 0.01) return null;
      return net > 0
        ? { from: a, to: b, amount }
        : { from: b, to: a, amount };
    })
    .filter(Boolean)
    .sort((a, b) => b.amount - a.amount);
}

function minimize(balance) {
  const debtors = [];
  const creditors = [];

  Object.entries(balance).forEach(([name, value]) => {
    const amount = roundMoney(value);
    if (amount < -0.01) debtors.push({ name, amount: -amount });
    if (amount > 0.01) creditors.push({ name, amount });
  });

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const transfers = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const amount = roundMoney(Math.min(debtors[i].amount, creditors[j].amount));

    transfers.push({
      from: debtors[i].name,
      to: creditors[j].name,
      amount
    });

    debtors[i].amount = roundMoney(debtors[i].amount - amount);
    creditors[j].amount = roundMoney(creditors[j].amount - amount);

    if (debtors[i].amount < 0.01) i++;
    if (creditors[j].amount < 0.01) j++;
  }

  return transfers;
}

function calculate(people, expenses, resultMode) {
  const balance = {};
  const paid = {};
  const consumed = {};
  const direct = {};

  people.forEach((person) => {
    balance[person] = 0;
    paid[person] = 0;
    consumed[person] = 0;
  });

  expenses.forEach((expense) => {
    paid[expense.payer] = (paid[expense.payer] || 0) + expense.amount;
    balance[expense.payer] = (balance[expense.payer] || 0) + expense.amount;

    getShares(expense).forEach((share) => {
      consumed[share.name] = (consumed[share.name] || 0) + share.amount;
      balance[share.name] = (balance[share.name] || 0) - share.amount;

      if (share.name !== expense.payer) {
        const key = `${share.name}|||${expense.payer}`;
        direct[key] = (direct[key] || 0) + share.amount;
      }
    });
  });

  return {
    balance,
    paid,
    consumed,
    transfers: resultMode === "minimal" ? minimize(balance) : simplifyDirect(direct)
  };
}

export default function App() {
  const [people, setPeople] = useState(initialPeople);
  const [personName, setPersonName] = useState("");
  const [meetingTitle, setMeetingTitle] = useState("Бар Custom");
  const [expenseTitle, setExpenseTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [payer, setPayer] = useState("В");
  const [mode, setMode] = useState("equal");
  const [selected, setSelected] = useState(initialPeople);
  const [exactAmounts, setExactAmounts] = useState({});
  const [resultMode, setResultMode] = useState("minimal");
  const [showDetails, setShowDetails] = useState(false);

  const [expenses, setExpenses] = useState([
    {
      id: crypto.randomUUID(),
      title: "Чек Custom",
      amount: 9460,
      payer: "В",
      mode: "exact",
      participants: [
        { name: "В", amount: 3336.67 },
        { name: "М", amount: 3512.67 },
        { name: "А", amount: 2610.66 }
      ]
    },
    {
      id: crypto.randomUUID(),
      title: "Чаевые",
      amount: 200,
      payer: "М",
      mode: "equal",
      participants: [{ name: "В" }, { name: "М" }, { name: "А" }]
    }
  ]);

  const total = useMemo(
    () => expenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0),
    [expenses]
  );

  const calc = useMemo(
    () => calculate(people, expenses, resultMode),
    [people, expenses, resultMode]
  );

  function addPerson() {
    const name = personName.trim();
    if (!name || people.includes(name)) return;

    setPeople([...people, name]);
    setSelected([...selected, name]);
    setPersonName("");

    if (!payer) setPayer(name);
  }

  function removePerson(name) {
    const nextPeople = people.filter((p) => p !== name);

    setPeople(nextPeople);
    setSelected(selected.filter((p) => p !== name));
    setExpenses(
      expenses
        .filter((expense) => expense.payer !== name)
        .map((expense) => ({
          ...expense,
          participants: expense.participants.filter((p) => p.name !== name)
        }))
        .filter((expense) => expense.participants.length)
    );

    if (payer === name) setPayer(nextPeople[0] || "");
  }

  function toggleSelected(name) {
    setSelected(
      selected.includes(name)
        ? selected.filter((p) => p !== name)
        : [...selected, name]
    );
  }

  function addExpense() {
    const numericAmount = Number(amount);

    if (!expenseTitle.trim()) return alert("Введите название расхода");
    if (!numericAmount || numericAmount <= 0) return alert("Введите сумму");
    if (!payer) return alert("Выберите, кто оплатил");
    if (!selected.length) return alert("Выберите участников");

    let participants = selected.map((name) => ({ name }));

    if (mode === "exact") {
      participants = selected.map((name) => ({
        name,
        amount: Number(exactAmounts[name]) || 0
      }));

      const exactTotal = roundMoney(
        participants.reduce((sum, p) => sum + p.amount, 0)
      );

      if (Math.abs(exactTotal - numericAmount) > 0.01) {
        return alert(
          `Точные суммы должны давать ${money(numericAmount)}. Сейчас: ${money(exactTotal)}`
        );
      }
    }

    setExpenses([
      ...expenses,
      {
        id: crypto.randomUUID(),
        title: expenseTitle.trim(),
        amount: numericAmount,
        payer,
        mode,
        participants
      }
    ]);

    setExpenseTitle("");
    setAmount("");
    setExactAmounts({});
  }

  function loadExample() {
    setExpenses([
      {
        id: crypto.randomUUID(),
        title: "Чек Custom",
        amount: 9460,
        payer: "В",
        mode: "exact",
        participants: [
          { name: "В", amount: 3336.67 },
          { name: "М", amount: 3512.67 },
          { name: "А", amount: 2610.66 }
        ]
      },
      {
        id: crypto.randomUUID(),
        title: "Чаевые",
        amount: 200,
        payer: "М",
        mode: "equal",
        participants: [{ name: "В" }, { name: "М" }, { name: "А" }]
      }
    ]);
  }

  return (
    <main className="app">
      <section className="hero">
        <div>
          <div className="logo">🌰</div>
          <h1>Жёлуди</h1>
          <p>Разделить счёт без споров.</p>
        </div>

        <div className="hero-card">
          <span>Всего</span>
          <strong>{money(total)}</strong>
        </div>
      </section>

      <section className="layout">
        <aside className="stack">
          <div className="card">
            <label>Название встречи</label>
            <input
              value={meetingTitle}
              onChange={(e) => setMeetingTitle(e.target.value)}
            />
          </div>

          <div className="card">
            <h2>Кабаны</h2>

            <div className="inline">
              <input
                value={personName}
                onChange={(e) => setPersonName(e.target.value)}
                placeholder="Имя"
                onKeyDown={(e) => e.key === "Enter" && addPerson()}
              />
              <button onClick={addPerson}>+</button>
            </div>

            <div className="people">
              {people.map((person) => (
                <div className="person" key={person}>
                  <strong>{person}</strong>
                  <button
                    className="ghost danger"
                    onClick={() => removePerson(person)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <h2>Режим</h2>
            <select
              value={resultMode}
              onChange={(e) => setResultMode(e.target.value)}
            >
              <option value="direct">Прямые долги</option>
              <option value="minimal">Минимум переводов</option>
            </select>
          </div>
        </aside>

        <section className="stack">
          <div className="card">
            <h2>{meetingTitle}</h2>
            <p className="muted">
              Добавь общий чек или отдельные расходы. Для чека с блюдами удобно выбрать “Точные суммы”.
            </p>

            <div className="grid2">
              <div>
                <label>Название</label>
                <input
                  value={expenseTitle}
                  onChange={(e) => setExpenseTitle(e.target.value)}
                  placeholder="чек / такси / чаевые"
                />
              </div>

              <div>
                <label>Сумма</label>
                <input
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  type="number"
                  placeholder="9460"
                />
              </div>
            </div>

            <div className="grid2">
              <div>
                <label>Кто оплатил</label>
                <select value={payer} onChange={(e) => setPayer(e.target.value)}>
                  {people.map((person) => (
                    <option key={person}>{person}</option>
                  ))}
                </select>
              </div>

              <div>
                <label>Как делим</label>
                <select value={mode} onChange={(e) => setMode(e.target.value)}>
                  <option value="equal">Поровну</option>
                  <option value="exact">Точные суммы</option>
                </select>
              </div>
            </div>

            <label>Участники расхода</label>
            <div className="chips">
              {people.map((person) => (
                <button
                  key={person}
                  className={selected.includes(person) ? "chip active" : "chip"}
                  onClick={() => toggleSelected(person)}
                >
                  {person}
                </button>
              ))}
            </div>

            {mode === "exact" && (
              <div className="exact">
                {selected.map((person) => (
                  <div key={person}>
                    <label>{person}</label>
                    <input
                      type="number"
                      value={exactAmounts[person] || ""}
                      onChange={(e) =>
                        setExactAmounts({
                          ...exactAmounts,
                          [person]: e.target.value
                        })
                      }
                      placeholder="0"
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="actions">
              <button onClick={addExpense}>Добавить желудь</button>
              <button className="secondary" onClick={loadExample}>
                Пример последнего чека
              </button>
              <button className="secondary" onClick={() => setExpenses([])}>
                Очистить
              </button>
            </div>
          </div>

          <div className="card">
            <h2>Расходы</h2>
            {expenses.length === 0 ? (
              <div className="empty">Пока нет расходов.</div>
            ) : (
              expenses.map((expense) => (
                <details className="expense" key={expense.id}>
                  <summary>
                    <span>
                      <strong>{expense.title}</strong>
                      <small>Оплатил {expense.payer}</small>
                    </span>
                    <b>{money(expense.amount)}</b>
                  </summary>

                  <div className="shares">
                    {getShares(expense).map((share) => (
                      <span key={share.name}>
                        {share.name}: {money(share.amount)}
                      </span>
                    ))}
                  </div>

                  <button
                    className="remove"
                    onClick={() =>
                      setExpenses(expenses.filter((x) => x.id !== expense.id))
                    }
                  >
                    Удалить
                  </button>
                </details>
              ))
            )}
          </div>

          <div className="card result-card">
            <div className="result-head">
              <div>
                <h2>Кто кому</h2>
                <p className="muted">
                  {resultMode === "direct"
                    ? "Прямые долги показывают происхождение долга."
                    : "Минимум переводов сокращает количество переводов."}
                </p>
              </div>
              <button
                className="secondary"
                onClick={() => setShowDetails(!showDetails)}
              >
                Расчет
              </button>
            </div>

            {calc.transfers.length === 0 ? (
              <div className="empty">Все в расчете.</div>
            ) : (
              calc.transfers.map((transfer, index) => (
                <div className="transfer" key={index}>
                  <span>
                    {transfer.from} → {transfer.to}
                  </span>
                  <strong>{money(transfer.amount)}</strong>
                </div>
              ))
            )}

            {showDetails && (
              <div className="details">
                <h3>Балансы</h3>
                {people.map((person) => (
                  <div className="balance" key={person}>
                    <strong>{person}</strong>
                    <span>оплатил {money(calc.paid[person] || 0)}</span>
                    <span>доля {money(calc.consumed[person] || 0)}</span>
                    <span>баланс {money(calc.balance[person] || 0)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </section>
    </main>
  );
}
