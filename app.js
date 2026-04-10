const app = {
    state: {
        goal: null,
        calories: 0,
        macros: { protein: 0, carbs: 0, fats: 0 },
        habits: [false, false, false],
        grocery: [],
        scannedProduct: null
    },

    scanner: null,

    // 1. Initialization
    init() {
        this.loadState();
        this.updateUI();
        this.setContextMessage();
        
        if (this.state.goal) {
            document.getElementById('onboarding').classList.remove('active');
            document.getElementById('app-container').classList.remove('hidden');
        }
    },

    loadState() {
        const saved = localStorage.getItem('nutriSmartState');
        if (saved) {
            this.state = JSON.parse(saved);
        }
    },

    saveState() {
        localStorage.setItem('nutriSmartState', JSON.stringify(this.state));
    },

    // 2. Onboarding Logic
    selectGoal(goal, el) {
        this.state.goal = goal;
        document.querySelectorAll('.goal-card').forEach(c => c.classList.remove('selected'));
        el.classList.add('selected');
    },

    completeOnboarding() {
        if (!this.state.goal) {
            alert("Please select a goal first!");
            return;
        }
        this.saveState();
        document.getElementById('onboarding').classList.remove('active');
        document.getElementById('app-container').classList.remove('hidden');
        this.updateUI();
        this.generateAIInsight();
    },

    // 3. Navigation
    switchTab(tab, el) {
        document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
        const targetScreen = document.getElementById(`screen-${tab}`);
        if (targetScreen) targetScreen.classList.add('active');
        
        document.querySelectorAll('.nav-item, .scan-btn-main').forEach(n => n.classList.remove('active'));
        el.classList.add('active');

        if (tab === 'scanner') {
            this.resetScanner(); // Ensure placeholder is visible
        } else {
            this.stopScanner();
        }
    },

    // 4. Scanner & API (Open Food Facts)
    async startScanner() {
        if (!window.isSecureContext && window.location.protocol !== 'file:') {
            alert("Camera requires HTTPS. Please use a secure connection.");
            return;
        }

        const placeholder = document.getElementById('scanner-placeholder');
        placeholder.innerHTML = "<i class='bx bx-loader-alt bx-spin'></i> Starting Camera...";
        
        this.scanner = new Html5Qrcode("reader");
        const config = { fps: 10, qrbox: { width: 250, height: 150 } };

        try {
            await this.scanner.start(
                { facingMode: "environment" },
                config,
                (decodedText) => {
                    this.stopScanner();
                    this.fetchProductData(decodedText);
                }
            );
        } catch (err) {
            alert("Camera access denied or error: " + err);
            document.getElementById('scanner-placeholder').classList.remove('hidden');
        }
    },

    stopScanner() {
        if (this.scanner) {
            this.scanner.stop().catch(() => {});
            this.scanner = null;
        }
    },

    async fetchProductData(barcode) {
        const url = `https://world.openfoodfacts.org/api/v0/product/${barcode}.json`;
        
        try {
            const resp = await fetch(url);
            const data = await resp.json();

            if (data.status === 1) {
                const product = data.product;
                const nutrients = product.nutriments;

                this.state.scannedProduct = {
                    name: product.product_name || "Unknown Product",
                    brand: product.brands || "Unknown Brand",
                    calories: Math.round(nutrients['energy-kcal_100g'] || 0),
                    protein: Math.round(nutrients.proteins_100g || 0),
                    carbs: Math.round(nutrients.carbohydrates_100g || 0),
                    fats: Math.round(nutrients.fat_100g || 0),
                    score: product.nutriscore_grade || "Unknown"
                };

                this.renderScanResult();
            } else {
                alert("Product not found. Try another barcode.");
                document.getElementById('scanner-placeholder').classList.remove('hidden');
            }
        } catch (err) {
            alert("Error fetching product data.");
        }
    },

    renderScanResult() {
        const p = this.state.scannedProduct;
        document.getElementById('res-name').innerText = p.name;
        document.getElementById('res-brand').innerText = p.brand;
        document.getElementById('res-cal').innerText = p.calories;
        document.getElementById('res-pro').innerText = p.protein + 'g';
        document.getElementById('res-carb').innerText = p.carbs + 'g';
        document.getElementById('res-fat').innerText = p.fats + 'g';

        const scoreEl = document.getElementById('res-score');
        scoreEl.innerText = `Nutriscore ${p.score.toUpperCase()}`;
        scoreEl.className = 'health-badge ' + this.getScoreColor(p.score);

        document.getElementById('scan-result').classList.remove('hidden');
    },

    getScoreColor(score) {
        if (['a', 'b'].includes(score)) return 'health-healthy';
        if (['c'].includes(score)) return 'health-moderate';
        return 'health-unhealthy';
    },

    logScannedMeal() {
        const p = this.state.scannedProduct;
        this.state.calories += p.calories;
        this.state.macros.protein += p.protein;
        this.state.macros.carbs += p.carbs;
        this.state.macros.fats += p.fats;
        
        this.saveState();
        this.updateUI();
        this.resetScanner();
        this.switchTab('dashboard', document.querySelector('.nav-item'));
        this.generateAIInsight("meal_logged");
    },

    resetScanner() {
        document.getElementById('scan-result').classList.add('hidden');
        document.getElementById('scanner-placeholder').classList.remove('hidden');
        document.getElementById('reader').innerHTML = "";
    },

    // 5. Dashboard Updates
    updateUI() {
        if (!this.state.goal) return;

        // Restore Habits
        const habitRows = document.querySelectorAll('#screen-dashboard .habit-row');
        habitRows.forEach((row, i) => {
            if (this.state.habits[i]) row.classList.add('done');
            else row.classList.remove('done');
        });

        // Goals mapping
        const goals = { 
            weight_loss: { cal: 1800, p: 120, c: 150, f: 50 },
            muscle_gain: { cal: 2800, p: 180, c: 300, f: 70 },
            balanced: { cal: 2200, p: 140, c: 200, f: 60 }
        };

        const target = goals[this.state.goal];
        
        // Update Ring
        const pct = Math.min((this.state.calories / target.cal) * 100, 100);
        const ring = document.getElementById('calorie-ring');
        if (ring) {
            ring.setAttribute('stroke-dasharray', `${pct}, 100`);
            document.getElementById('cal-percent').innerText = `${Math.floor(pct)}%`;
        }

        // Update Macro Bars
        this.updateBar('protein', this.state.macros.protein, target.p);
        this.updateBar('carbs', this.state.macros.carbs, target.c);
        this.updateBar('fats', this.state.macros.fats, target.f);

        // Render Grocery
        this.renderGrocery();
    },

    updateBar(id, val, target) {
        const pct = Math.min((val / target) * 100, 100);
        document.getElementById(`bar-${id}`).style.width = pct + '%';
        document.getElementById(`label-${id}`).innerText = `${val} / ${target}g`;
    },

    // 6. Google Gemini Integration (Simulated for Demo)
    async generateAIInsight(trigger = "daily") {
        const insightEl = document.getElementById('ai-insight');
        insightEl.innerHTML = "<i class='bx bx-loader-alt bx-spin'></i> AI is thinking...";

        // Simulate AI context gathering
        const hour = new Date().getHours();
        const goal = this.state.goal;
        
        let promptResponse = "";
        
        // Logic branches for "Logical Decision Making"
        if (trigger === "meal_logged") {
            const p = this.state.scannedProduct;
            if (p.score === 'a' || p.score === 'b') {
                promptResponse = `Excellent choice with ${p.name}! It's high in protein and fits your ${goal.replace('_', ' ')} path perfectly.`;
            } else {
                promptResponse = `${p.name} is a bit high in fats. Balance your next meal with some leafy greens or lean protein.`;
            }
        } else {
            if (hour < 11) promptResponse = "Good morning! Start with a high-protein breakfast to fuel your muscles for the day.";
            else if (hour < 16) promptResponse = "Mid-day energy check: Have you had enough water? Pair your lunch with a complex carb for steady focus.";
            else promptResponse = "The evening is here. Aim for a light dinner to improve your sleep quality and metabolism.";
        }

        // Add weather context
        const temp = 28; // Simulated 28C
        if (temp > 25) promptResponse += " It's quite warm today, stay hydrated!";

        // Delay to simulate "AI processing"
        setTimeout(() => {
            insightEl.innerText = promptResponse;
        }, 1500);
    },

    // 7. Context & Helpers
    setContextMessage() {
        const msgs = [
            "Great time for a healthy snack!",
            "Did you know? Fiber helps with satiety.",
            "Stay consistent, you're doing great!",
            "Fueling your body is a form of self-care."
        ];
        document.getElementById('context-msg').innerText = msgs[Math.floor(Math.random() * msgs.length)];
    },

    // 8. Grocery Logic
    addGroceryItem() {
        const input = document.getElementById('grocery-input');
        const text = input.value.trim();
        if (text) {
            this.state.grocery.push({ id: Date.now(), text, checked: false });
            input.value = "";
            this.saveState();
            this.renderGrocery();
        }
    },

    toggleGrocery(id) {
        const item = this.state.grocery.find(i => i.id === id);
        if (item) {
            item.checked = !item.checked;
            this.saveState();
            this.renderGrocery();
        }
    },

    renderGrocery() {
        const list = document.getElementById('grocery-list');
        list.innerHTML = "";
        this.state.grocery.forEach(item => {
            const div = document.createElement('div');
            div.className = `habit-row ${item.checked ? 'done' : ''}`;
            div.innerHTML = `
                <div class="check-box" onclick="app.toggleGrocery(${item.id})"><i class='bx bx-check'></i></div>
                <span>${item.text}</span>
            `;
            list.appendChild(div);
        });
    },

    toggleHabit(index, el) {
        this.state.habits[index] = !this.state.habits[index];
        el.classList.toggle('done');
        this.saveState();
    }
};

document.addEventListener('DOMContentLoaded', () => app.init());
