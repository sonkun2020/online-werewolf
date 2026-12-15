
import { GAME_CONFIG } from "./game-config.js";

export class SmoothMovement {
  constructor(options) {
    this.o = options;
    this.layer = document.getElementById(options.layerId);

    this.position = {
      x: options.x ?? 50,
      y: options.y ?? 50
    };

    this.facing = "right";
    this.players = new Map();
    this.keys = new Set();

    this.active = false;
    this.speed = options.speed ?? GAME_CONFIG.PLAYER_SPEED;
    this.radius = options.radius ?? GAME_CONFIG.PLAYER_RADIUS;
    this.obstacles = options.obstacles ?? [];

    this.raf = 0;
    this.lastFrame = 0;
    this.lastSend = 0;
    this.sendPending = false;
    this.lastHeartbeat = 0;
    this.handlers = [];

    this.onDown = this.onDown.bind(this);
    this.onUp = this.onUp.bind(this);
    this.onBlur = this.onBlur.bind(this);
    this.frame = this.frame.bind(this);
  }

  clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  hit(x, y, radius, obstacle) {
    const cx = this.clamp(
      x,
      obstacle.x,
      obstacle.x + obstacle.width
    );

    const cy = this.clamp(
      y,
      obstacle.y,
      obstacle.y + obstacle.height
    );

    return (x - cx) ** 2 + (y - cy) ** 2 < radius ** 2;
  }

  canMove(x, y) {
    if (x < 2 || x > 98 || y < 5 || y > 95) {
      return false;
    }

    return !this.obstacles.some(obstacle =>
      this.hit(x, y, this.radius, obstacle)
    );
  }

  direction(key) {
    return {
      w: "up",
      arrowup: "up",
      s: "down",
      arrowdown: "down",
      a: "left",
      arrowleft: "left",
      d: "right",
      arrowright: "right"
    }[key.toLowerCase()];
  }

  onDown(event) {
    const direction = this.direction(event.key);
    if (!direction) return;

    const scope = document.getElementById(this.o.scopeId);

    if (!scope || scope.classList.contains("hidden")) return;

    if (
      event.target instanceof HTMLElement &&
      event.target.closest("input,textarea,select,button")
    ) {
      return;
    }

    event.preventDefault();
    this.keys.add(direction);
  }

  onUp(event) {
    const direction = this.direction(event.key);
    if (direction) this.keys.delete(direction);
  }

  onBlur() {
    this.keys.clear();
  }

  setupButtons() {
    document.querySelectorAll(this.o.buttonSelector).forEach(button => {
      const direction = button.dataset[this.o.directionAttribute];

      if (!direction || button.dataset.movementBound) return;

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

      const lost = () => this.keys.delete(direction);

      button.addEventListener("pointerdown", down);
      button.addEventListener("pointerup", up);
      button.addEventListener("pointercancel", up);
      button.addEventListener("lostpointercapture", lost);

      this.handlers.push({
        button,
        down,
        up,
        lost
      });
    });
  }

  token(player) {
    if (!this.layer) return null;

    let element = document.getElementById(
      this.o.tokenPrefix + player.user_id
    );

    if (!element) {
      element = document.createElement("div");
      element.id = this.o.tokenPrefix + player.user_id;
      element.className = this.o.tokenClass;

      const body = document.createElement("div");
      body.className = this.o.bodyClass;

      const name = document.createElement("div");
      name.className = this.o.nameClass;

      element.append(body, name);
      this.layer.append(element);
    }

    element.classList.toggle(
      "is-me",
      player.user_id === this.o.user.id
    );

    element.style.left = player.x + "%";
    element.style.top = player.y + "%";

    const body = element.querySelector("." + this.o.bodyClass);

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

    element.querySelector("." + this.o.nameClass).textContent =
      player.display_name;

    return element;
  }

  renderLocal() {
    const player = {
      user_id: this.o.user.id,
      display_name: this.o.displayName,
      x: this.position.x,
      y: this.position.y,
      facing: this.facing,
      color: "#2ecc71"
    };

    this.players.set(player.user_id, player);
    this.token(player);
  }

  updateRemote(payload) {
    if (
      !payload?.user_id ||
      payload.user_id === this.o.user.id ||
      typeof payload.x !== "number" ||
      typeof payload.y !== "number"
    ) {
      return;
    }

    const old = this.players.get(payload.user_id);

    const next = {
      user_id: payload.user_id,
      display_name: String(
        payload.display_name || "プレイヤー"
      ).slice(0, 12),

      x: old?.x ?? payload.x,
      y: old?.y ?? payload.y,

      targetX: this.clamp(payload.x, 2, 98),
      targetY: this.clamp(payload.y, 5, 95),

      facing: payload.facing === "left" ? "left" : "right",
      color: payload.color || "#3498db"
    };

    this.players.set(payload.user_id, next);

    if (!old) this.token(next);
  }

  removeRemote(userId) {
    this.players.delete(userId);

    document
      .getElementById(this.o.tokenPrefix + userId)
      ?.remove();
  }

  input() {
    let x =
      (this.keys.has("right") ? 1 : 0) -
      (this.keys.has("left") ? 1 : 0);

    let y =
      (this.keys.has("down") ? 1 : 0) -
      (this.keys.has("up") ? 1 : 0);

    if (x && y) {
      x *= Math.SQRT1_2;
      y *= Math.SQRT1_2;
    }

    return { x, y };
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

    if (this.canMove(nextX, this.position.y)) {
      this.position.x = nextX;
    }

    if (this.canMove(this.position.x, nextY)) {
      this.position.y = nextY;
    }

    if (dx < -0.0001) this.facing = "left";
    if (dx > 0.0001) this.facing = "right";

    this.renderLocal();
  }

  getPosition() {
    return {
      x: this.position.x,
      y: this.position.y
    };
  }

  teleport(x, y) {
    const nextX = this.clamp(x, 2, 98);
    const nextY = this.clamp(y, 5, 95);

    this.position.x = nextX;
    this.position.y = nextY;

    this.renderLocal();
  }

  async sendNow() {
    if (!this.active || this.sendPending) return;

    this.sendPending = true;

    try {
      await this.o.onSend({
        user_id: this.o.user.id,
        display_name: this.o.displayName,
        x: this.position.x,
        y: this.position.y,
        facing: this.facing,
        sent_at: Date.now()
      });
    } catch (error) {
      console.warn("位置情報の送信に失敗しました。", error);
    } finally {
      this.sendPending = false;
    }
  }

  frame(time) {
    if (!this.active) return;

    if (!this.lastFrame) this.lastFrame = time;

    const dt = Math.min(
      (time - this.lastFrame) / 1000,
      0.05
    );

    this.lastFrame = time;

    const movement = this.input();

    if (movement.x || movement.y) {
      this.move(
        movement.x * this.speed * dt,
        movement.y * this.speed * dt
      );

      if (
        time - this.lastSend >
        GAME_CONFIG.POSITION_SEND_MS
      ) {
        this.lastSend = time;
        this.sendNow();
      }
    }

    // 他プレイヤーの位置を滑らかに補間する
    const blend = 1 - Math.exp(-15 * dt);

    for (const player of this.players.values()) {
      if (player.user_id === this.o.user.id) continue;

      if (typeof player.targetX === "number") {
        player.x += (player.targetX - player.x) * blend;
        player.y += (player.targetY - player.y) * blend;

        this.token(player);
      }
    }

    // 止まっている時も定期的に位置を送信する
    if (
      time - this.lastHeartbeat >
      GAME_CONFIG.POSITION_HEARTBEAT_MS
    ) {
      this.lastHeartbeat = time;

      if (!movement.x && !movement.y) {
        this.sendNow();
      }
    }

    this.raf = requestAnimationFrame(this.frame);
  }

  start() {
    if (this.active) return;

    this.active = true;
    this.lastFrame = 0;

    this.renderLocal();

    window.addEventListener("keydown", this.onDown);
    window.addEventListener("keyup", this.onUp);
    window.addEventListener("blur", this.onBlur);

    this.setupButtons();

    this.raf = requestAnimationFrame(this.frame);
  }

  stop() {
    this.active = false;
    this.keys.clear();

    cancelAnimationFrame(this.raf);

    window.removeEventListener("keydown", this.onDown);
    window.removeEventListener("keyup", this.onUp);
    window.removeEventListener("blur", this.onBlur);

    for (const handler of this.handlers) {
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

    this.handlers = [];
  }
}
