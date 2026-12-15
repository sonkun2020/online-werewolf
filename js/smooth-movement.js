
export class SmoothMovement {
  constructor(options) {
    this.options = options;
    this.layer = document.getElementById(options.layerId);

    this.position = {
      x: options.x ?? 50,
      y: options.y ?? 50
    };

    this.facing = "right";
    this.players = new Map();
    this.keys = new Set();

    this.speed = options.speed ?? 24;
    this.radius = options.radius ?? 1.7;
    this.obstacles = options.obstacles ?? [];

    this.active = false;
    this.animationId = null;
    this.lastFrame = 0;
    this.lastSend = 0;
    this.lastHeartbeat = 0;
    this.sendPending = false;

    this.buttonHandlers = [];

    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleKeyUp = this.handleKeyUp.bind(this);
    this.handleBlur = this.handleBlur.bind(this);
    this.frame = this.frame.bind(this);
  }

  clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  circleHitsRect(x, y, radius, rect) {
    const closestX = this.clamp(
      x,
      rect.x,
      rect.x + rect.width
    );

    const closestY = this.clamp(
      y,
      rect.y,
      rect.y + rect.height
    );

    const dx = x - closestX;
    const dy = y - closestY;

    return dx * dx + dy * dy < radius * radius;
  }

  canMoveTo(x, y) {
    if (x < 2 || x > 98 || y < 5 || y > 95) {
      return false;
    }

    for (const obstacle of this.obstacles) {
      if (this.circleHitsRect(x, y, this.radius, obstacle)) {
        return false;
      }
    }

    return true;
  }

  getDirection(key) {
    const directions = {
      w: "up",
      arrowup: "up",
      s: "down",
      arrowdown: "down",
      a: "left",
      arrowleft: "left",
      d: "right",
      arrowright: "right"
    };

    return directions[key.toLowerCase()] ?? null;
  }

  handleKeyDown(event) {
    const direction = this.getDirection(event.key);
    if (!direction) return;

    const scope = document.getElementById(
      this.options.scopeId
    );

    if (!scope || scope.classList.contains("hidden")) {
      return;
    }

    if (
      event.target instanceof HTMLElement &&
      event.target.closest("input, textarea, select, button")
    ) {
      return;
    }

    event.preventDefault();
    this.keys.add(direction);
  }

  handleKeyUp(event) {
    const direction = this.getDirection(event.key);

    if (direction) {
      this.keys.delete(direction);
    }
  }

  handleBlur() {
    this.keys.clear();
  }

  setupButtons() {
    const buttons = document.querySelectorAll(
      this.options.buttonSelector
    );

    buttons.forEach(button => {
      const direction =
        button.dataset[this.options.directionAttribute];

      if (!direction || button.dataset.movementBound) {
        return;
      }

      button.dataset.movementBound = "1";

      const down = event => {
        event.preventDefault();

        try {
          button.setPointerCapture(event.pointerId);
        } catch (_) {}

        this.keys.add(direction);
      };

      const up = event => {
        event.preventDefault();
        this.keys.delete(direction);
      };

      const lost = () => {
        this.keys.delete(direction);
      };

      button.addEventListener("pointerdown", down);
      button.addEventListener("pointerup", up);
      button.addEventListener("pointercancel", up);
      button.addEventListener("lostpointercapture", lost);

      this.buttonHandlers.push({
        button,
        down,
        up,
        lost
      });
    });
  }

  createToken(player) {
    if (!this.layer) return null;

    const tokenId =
      this.options.tokenPrefix + player.user_id;

    let token = document.getElementById(tokenId);

    if (!token) {
      token = document.createElement("div");
      token.id = tokenId;
      token.className = this.options.tokenClass;

      const body = document.createElement("div");
      body.className = this.options.bodyClass;

      const name = document.createElement("div");
      name.className = this.options.nameClass;

      token.append(body, name);
      this.layer.appendChild(token);
    }

    token.classList.toggle(
      "is-me",
      player.user_id === this.options.user.id
    );

    token.style.left = player.x + "%";
    token.style.top = player.y + "%";

    const body = token.querySelector(
      "." + this.options.bodyClass
    );

    body.style.setProperty(
      "--player-color",
      player.color || "#3498db"
    );

    body.classList.toggle(
      "facing-left",
      player.facing === "left"
    );

    body.classList.toggle(
      "facing-right",
      player.facing !== "left"
    );

    token.querySelector(
      "." + this.options.nameClass
    ).textContent = player.display_name;

    return token;
  }

  renderLocal() {
    const player = {
      user_id: this.options.user.id,
      display_name: this.options.displayName,
      x: this.position.x,
      y: this.position.y,
      facing: this.facing,
      color: "#2ecc71"
    };

    this.players.set(player.user_id, player);
    this.createToken(player);
  }

  updateRemote(payload) {
    if (!payload?.user_id) return;

    if (payload.user_id === this.options.user.id) {
      return;
    }

    if (
      typeof payload.x !== "number" ||
      typeof payload.y !== "number"
    ) {
      return;
    }

    const old = this.players.get(payload.user_id);

    const player = {
      user_id: payload.user_id,
      display_name: String(
        payload.display_name || "プレイヤー"
      ).slice(0, 12),

      x: old?.x ?? payload.x,
      y: old?.y ?? payload.y,

      targetX: this.clamp(payload.x, 2, 98),
      targetY: this.clamp(payload.y, 5, 95),

      facing: payload.facing === "left"
        ? "left"
        : "right",

      color: payload.color || "#3498db"
    };

    this.players.set(player.user_id, player);

    if (!old) {
      this.createToken(player);
    }
  }

  removeRemote(userId) {
    this.players.delete(userId);

    const token = document.getElementById(
      this.options.tokenPrefix + userId
    );

    if (token) token.remove();
  }

  getInput() {
    let dx = 0;
    let dy = 0;

    if (this.keys.has("left")) dx -= 1;
    if (this.keys.has("right")) dx += 1;
    if (this.keys.has("up")) dy -= 1;
    if (this.keys.has("down")) dy += 1;

    if (dx !== 0 && dy !== 0) {
      dx *= Math.SQRT1_2;
      dy *= Math.SQRT1_2;
    }

    return { dx, dy };
  }

  move(dx, dy) {
    const nextX = this.clamp(
      this.position.x + dx,
      2,
      98
    );

    const nextY = this.clamp(
      this.position.y + dy,
      5,
      95
    );

    // 横方向と縦方向を別々に判定して壁沿いに移動できるようにする
    if (this.canMoveTo(nextX, this.position.y)) {
      this.position.x = nextX;
    }

    if (this.canMoveTo(this.position.x, nextY)) {
      this.position.y = nextY;
    }

    if (dx < -0.0001) {
      this.facing = "left";
    } else if (dx > 0.0001) {
      this.facing = "right";
    }

    this.renderLocal();
  }

  async sendNow() {
    if (!this.active || this.sendPending) return;

    this.sendPending = true;

    try {
      await this.options.onSend({
        user_id: this.options.user.id,
        display_name: this.options.displayName,
        x: this.position.x,
        y: this.position.y,
        facing: this.facing,
        sent_at: Date.now()
      });
    } catch (error) {
      console.error("位置送信エラー:", error);
    } finally {
      this.sendPending = false;
    }
  }

  frame(timestamp) {
    if (!this.active) return;

    if (!this.lastFrame) {
      this.lastFrame = timestamp;
    }

    const delta = Math.min(
      (timestamp - this.lastFrame) / 1000,
      0.05
    );

    this.lastFrame = timestamp;

    const input = this.getInput();

    if (input.dx !== 0 || input.dy !== 0) {
      this.move(
        input.dx * this.speed * delta,
        input.dy * this.speed * delta
      );

      if (timestamp - this.lastSend >= 100) {
        this.lastSend = timestamp;
        this.sendNow();
      }
    }

    // 他プレイヤーの位置を滑らかに補間
    const blend = 1 - Math.exp(-15 * delta);

    for (const player of this.players.values()) {
      if (player.user_id === this.options.user.id) {
        continue;
      }

      if (
        typeof player.targetX === "number" &&
        typeof player.targetY === "number"
      ) {
        player.x += (player.targetX - player.x) * blend;
        player.y += (player.targetY - player.y) * blend;

        this.createToken(player);
      }
    }

    // 停止中も定期的に位置を知らせる
    if (timestamp - this.lastHeartbeat >= 1800) {
      this.lastHeartbeat = timestamp;

      if (input.dx === 0 && input.dy === 0) {
        this.sendNow();
      }
    }

    this.animationId = requestAnimationFrame(this.frame);
  }

  start() {
    if (this.active) return;

    this.active = true;
    this.lastFrame = 0;
    this.lastSend = 0;
    this.lastHeartbeat = 0;

    window.addEventListener(
      "keydown",
      this.handleKeyDown
    );

    window.addEventListener(
      "keyup",
      this.handleKeyUp
    );

    window.addEventListener(
      "blur",
      this.handleBlur
    );

    this.setupButtons();
    this.renderLocal();
    this.sendNow();

    this.animationId = requestAnimationFrame(this.frame);
  }

  stop() {
    this.active = false;
    this.keys.clear();

    if (this.animationId !== null) {
      cancelAnimationFrame(this.animationId);
      this.animationId = null;
    }

    window.removeEventListener(
      "keydown",
      this.handleKeyDown
    );

    window.removeEventListener(
      "keyup",
      this.handleKeyUp
    );

    window.removeEventListener(
      "blur",
      this.handleBlur
    );

    for (const handler of this.buttonHandlers) {
      handler.button.removeEventListener(
        "pointerdown",
        handler.down
      );

      handler.button.removeEventListener(
        "pointerup",
        handler.up
      );

      handler.button.removeEventListener(
        "pointercancel",
        handler.up
      );

      handler.button.removeEventListener(
        "lostpointercapture",
        handler.lost
      );

      delete handler.button.dataset.movementBound;
    }

    this.buttonHandlers = [];
  }
}
