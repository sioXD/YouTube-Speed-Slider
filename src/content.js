class NormalPlayerObserver {
	// ytd-watch-flexy > #player-theater-container > #player-container > ytd-player#ytd-player > #container > #movie_player
	//                                                                                                                      > .html5-video-container > video
	//                                                                                                                      > .ytp-chrome-bottom > .ytp-chrome-controls > .ytp-left-controls

	/**
	 * @param {(video: HTMLVideoElement, vcLeft: Element)} newPlayerCallback
	 */
	constructor(newPlayerCallback) {
		this._newPlayerCallback = newPlayerCallback;
		this._find();
	}
	_find() {
		if (this._tryIdentify()) return;
		document.addEventListener("yt-navigate-finish", this._onNavFinish.bind(this));
	}
	_tryIdentify() {
		let video = document.querySelector("video");
		if (!video) return false;

		let vcLeft = document.querySelector(".ytp-left-controls");
		if (!vcLeft) return false;

		this._newPlayerCallback(video, vcLeft);
		return true;
	}
	_onNavFinish() {
		if (this._navTimeout) clearTimeout(this._navTimeout);
		this._navTimeout = setTimeout(() => {
			this._navTimeout = null;
			this._tryIdentify();
		}, 500);
	}
}

class ShortsPlayerObserver {
	// Shorts player DOM element layout (video and controls):
	// #shorts-container > #shorts-inner-container > ytd-reel-video-renderer[id][is-active][show-player-controls] > #player-container
	//                                                                                                                            > ytd-player#player > #container.ytd-player > #shorts-player > .html5-video-container > video
	//                                                                                                                            > .player-controls > ytd-shorts-player-controls > yt-icon-button
	// #shorts-inner-container > ytd-reel-video-renderer is loaded and inserted in sets of 10
	// delayed async load and insert of #player-container > ytd-player#player

	/**
	 * @param {(videoElement: HTMLVideoElement, controlsContainer: Element)} newPlayerCallback
	 */
	constructor(newPlayerCallback) {
		/** @type {(videoElement: HTMLVideoElement, controlsContainer: Element)} */
		this._newPlayerCallback = newPlayerCallback;
		/** @type {MutationObserver} */
		this._observer = new MutationObserver(this._onMutation.bind(this));
		this._observerVideo = new MutationObserver(this._onVideoMutation.bind(this));

		this._findAndObserve();
		document.addEventListener("yt-navigate-finish", this._findAndObserve.bind(this));
	}

	_findAndObserve() {
		let container = document.querySelector("#shorts-inner-container");
		if (!container) return;
		this._observer.observe(container, { childList: true });
	}

	/**
	 * @type {MutationCallback}
	 */
	_onMutation(mutList, observer) {
		for (let mut of mutList) {
			if (mut.type !== "childList") continue;

			for (let newNode of mut.addedNodes) {
				if (newNode.nodeName !== "YTD-REEL-VIDEO-RENDERER") continue;

				let playerContainer = newNode.querySelector("#player-container");
				this._tryPlayerContainer(playerContainer);
			}
		}
	}

	_tryPlayerContainer(playerContainer) {
		let videoElement = playerContainer.querySelector("video");
		if (!videoElement) {
			this._observerVideo.observe(playerContainer, { childList: true });
			return;
		}

		let controlsContainer = playerContainer.querySelector(".player-controls > ytd-shorts-player-controls");
		if (!controlsContainer) throw new Error("Unexpected: player controls container missing in player container");

		this._newPlayerCallback(videoElement, controlsContainer);
	}

	/**
	 * @type {MutationCallback}
	 */
	_onVideoMutation(mutList, observer) {
		for (let mut of mutList) {
			if (mut.type !== "childList") continue;

			for (let newNode of mut.addedNodes) {
				if (newNode.id !== "player") continue;

				let playerContainer = newNode.closest("#player-container");
				this._tryPlayerContainer(playerContainer);
			}
		}
	}
}

class Instance {
	/**
	 * @param {HTMLVideoElement} video
	 * @param {Element} controlsContainer
	 */
	constructor(video, controlsContainer) {
		/** @type {HTMLVideoElement} */
		this._video = video;
		this._controlsContainer = controlsContainer;

		this._removeExisting();
		this._create();
		this._bind();
		this._loadSavedSpeed().then(() => {
			this._updateRateDisplay();
			this._updateControlVisibility();
			this._updateValueVisibility();
			this._insert();
		});
	}

	async _loadSavedSpeed() {
		const values = await chrome.storage.local.get({ "save-speed": "never", "last-speed": 1.0 });
		console.debug("LOADED: ", values);

		if (values["save-speed"] === "always") {
			this._setPlaybackRate(values["last-speed"]);
		} else {
			this._setPlaybackRate(1.0);
		}
	}

	_setPlaybackRate(rate) {
		let clamped = Number(rate);
		if (!Number.isFinite(clamped) || clamped <= 0) {
			clamped = 0;
		} else if (clamped < 0.0625) {
			clamped = clamped < this._video.playbackRate ? 0 : 0.0625;
		} else if (clamped > 16) {
			clamped = 16;
		}
		this._video.playbackRate = clamped;
		return clamped;
	}

	async _saveCurrentSpeed() {
		const values = await chrome.storage.local.get({ "save-speed": "always" });

		if (values["save-speed"] === "always") {
			chrome.storage.local.set({ "last-speed": this._video.playbackRate });
		}
	}

	_removeExisting() {
		let existing = this._controlsContainer.querySelector(".pbspeed-container");
		if (existing) existing.remove();
	}
	_create() {
		let container = document.createElement("div");
		container.className = "pbspeed-container";

		let inner = document.createElement("div");
		inner.className = "pbspeed-inner";

		if (!document.querySelector("#pbspeed-slider-style")) {
			const style = document.createElement("style");
			style.id = "pbspeed-slider-style";
			style.textContent = `
            .pbspeed-container {
                margin: var(--yt-delhi-pill-top-height, 8px) 8px var(--yt-delhi-pill-top-height, 8px) 0 !important;
                height: var(--yt-delhi-pill-height, 40px) !important;
                display: flex !important;
                padding: 0 4px !important;
                align-items: center !important;
                box-sizing: border-box !important;
                border-radius: 28px !important;
                background: var(--yt-sys-color-baseline--overlay-background-medium-light, rgba(0, 0, 0, 0.3)) !important;
                backdrop-filter: var(--yt-frosted-glass-backdrop-filter-override, blur(16px)) !important;
                text-shadow: 0 0 2px rgb(0, 0, 0) !important;
            }
            .ytp-big-mode:not(.ytp-xsmall-width-mode) .pbspeed-container {
                height: var(--yt-delhi-big-mode-pill-height, 48px) !important;
                margin-top: var(--yt-delhi-big-mode-pill-top-height, 12px) !important;
                margin-bottom: var(--yt-delhi-big-mode-pill-top-height, 12px) !important;
            }
            .ytp-xsmall-width-mode .pbspeed-container {
                height: 40px !important;
            }
            .pbspeed-slider::-webkit-slider-thumb {
                -webkit-appearance: none;
                width: 12px;
                height: 12px;
                border-radius: 50%;
                background: #ffffff;
                filter: drop-shadow(rgba(0, 0, 0, 0.8) 0px 0px 1px);
                cursor: pointer;
                border: none;
                margin-top: -5px;
            }
            .pbspeed-slider::-moz-range-thumb {
                width: 12px;
                height: 12px;
                border-radius: 50%;
                background: #ffffff;
                filter: drop-shadow(rgba(0, 0, 0, 0.8) 0px 0px 1px);
                cursor: pointer;
                border: none;
            }
            .pbspeed-slider::-webkit-slider-runnable-track {
                height: 2px;
                border-radius: 2px;
                background: linear-gradient(to right, #ffffff var(--fill, 0%), rgba(255, 255, 255, 0.2) var(--fill, 0%));
                width: 100%;
            }
            .pbspeed-slider::-moz-range-track {
                height: 2px;
                border-radius: 2px;
                background: rgba(255, 255, 255, 0.2);
                width: 100%;
            }
            .pbspeed-slider::-moz-range-progress {
                height: 2px;
                border-radius: 2px;
                background: #ffffff;
            }
            .pbspeed-inner {
                height: calc(100% - 8px) !important;
                margin: 0 !important;
                border-radius: 28px !important;
                background-color: transparent !important;
                transition: background-color 0.2s cubic-bezier(0.05, 0, 0, 1) !important;
                display: flex !important;
                align-items: center !important;
            }
            .pbspeed-inner:hover {
                background-color: var(--yt-sys-color-baseline--overlay-button-secondary, rgba(255, 255, 255, 0.1)) !important;
            }
            .pbspeed-inner:active {
                background-color: var(--yt-sys-color-baseline--overlay-tonal-hover, rgba(255, 255, 255, 0.2)) !important;
            }
            .rdisplay {
                padding: 0 4px !important;
                border-radius: 28px !important;
                background: transparent !important;
                display: flex !important;
                align-items: center !important;
                height: 100% !important;
                font-size: 14px !important;
                font-weight: 500 !important;
                line-height: 1 !important;
                user-select: none !important;
            }
            .ytp-big-mode:not(.ytp-xsmall-width-mode) .rdisplay {
                font-size: 16px !important;
            }
            .pbspeed-slider {
                width: 0 !important;
                min-width: 0 !important;
                height: 16px !important;
                opacity: 0;
                margin: 0 !important;
                -webkit-appearance: none;
                -moz-appearance: none;
                appearance: none;
                background: transparent !important;
                border: none !important;
                outline: none !important;
                cursor: pointer;
                /* YouTube volume slider uses: 0.2s cubic-bezier(0.05, 0, 0, 1) (open: 0,0,0.2,1 / close: 0.4,0,1,1) — intentionally kept at 0.3s ease */
                transition: width 0.3s ease, opacity 0.3s ease, margin 0.3s ease !important;
            }
            .pbspeed-container.slider-visible .pbspeed-slider {
                width: 52px !important;
                opacity: 1;
                margin: 0 12px 0 4px !important;
            }
            .ytp-big-mode:not(.ytp-xsmall-width-mode) .pbspeed-container.slider-visible .pbspeed-slider {
                width: 78px !important;
            }
            .pbspeed-value {
                padding-left: 6px !important;
                padding-right: 4px !important;
                line-height: 1 !important;
            }
            .pbspeed-icon {
                width: 24px !important;
                height: 24px !important;
                display: block !important;
                flex-shrink: 0 !important;
                filter: drop-shadow(rgba(0, 0, 0, 0.8) 0px 0px 1px) !important;
                transform: scaleX(-1);
                transition: transform 0.1s ease !important;
            }
            .ytp-xsmall-width-mode .pbspeed-icon {
                width: 18px !important;
                height: 18px !important;
            }
        `;
			document.head.appendChild(style);
		}

		const svgNS = "http://www.w3.org/2000/svg";
		const icon = document.createElementNS(svgNS, "svg");
		icon.setAttribute("class", "pbspeed-icon");
		icon.setAttribute("viewBox", "0 0 24 24");
		icon.setAttribute("width", "24");
		icon.setAttribute("height", "24");
		icon.setAttribute("fill", "currentColor");

		const path = document.createElementNS(svgNS, "path");
		path.setAttribute(
			"d",
			"M12 1c1.44 0 2.87.28 4.21.83a11 11 0 0 1 3.45 2.27l-1.81 1.05A9 9 0 0 0 3 12a9 9 0 0 0 18-.00l-.01-.44a8.99 8.99 0 0 0-.14-1.20l1.81-1.05A11.00 11.00 0 0 1 10.51 22.9 11 11 0 0 1 12 1Zm7.08 6.25-7.96 3.25a1.74 1.74 0 1 0 1.73 2.99l6.8-5.26a.57.57 0 0 0-.56-.98Z"
		);
		icon.appendChild(path);

		const rateDisplay = document.createElement("span");
		rateDisplay.className = "pbspeed-value";

		const display = document.createElement("div");
		display.className = "rdisplay";
		display.append(icon, rateDisplay);

		const slider = document.createElement("input");
		slider.id = "slider";
		slider.className = "pbspeed-slider";
		slider.type = "range";
		slider.min = "0";
		slider.max = "5";
		slider.step = "0.1";

		inner.append(display, slider);
		container.appendChild(inner);

		this._container = container;
		this._inner = inner;
		this._display = display;
		this._rateDisplay = rateDisplay;
		this._icon = icon;
		this._slider = slider;
	}
	_bind() {
		this._boundRateChange = this._updateRateDisplay.bind(this);
		this._video.addEventListener("ratechange", this._boundRateChange);

		this._slider.addEventListener("input", this._onSliderInput.bind(this));

		this._boundPointerDown = this._onTrackPointerDown.bind(this);
		this._boundPointerMove = this._onTrackPointerMove.bind(this);
		this._boundPointerUp = this._onTrackPointerUp.bind(this);
		this._container.addEventListener("pointerdown", this._boundPointerDown);
		this._container.addEventListener("pointermove", this._boundPointerMove);
		this._container.addEventListener("pointerup", this._boundPointerUp);
		this._container.addEventListener("pointercancel", this._boundPointerUp);

		this._boundPointerLeave = () => {
			this._isDragging = false;
			this._container.style.cursor = "";
		};
		this._container.addEventListener("pointerleave", this._boundPointerLeave);

		this._container.addEventListener("wheel", this._onSliderWheel.bind(this));

		this._display.addEventListener("click", this._onRdisplayClick.bind(this));
		this._display.style.cursor = "pointer";

		this._boundShowSlider = () => this._container.classList.add("slider-visible");
		this._boundHideSlider = () => this._container.classList.remove("slider-visible");
		this._chromeControls =
			this._controlsContainer.closest(".ytp-chrome-controls") || this._controlsContainer.parentElement;
		this._display.addEventListener("mouseenter", this._boundShowSlider);
		this._chromeControls.addEventListener("mouseleave", this._boundHideSlider);

		this._updateSliderRange();

		this._boundStorageChanged = (changes, area) => {
			if (area === "local") {
				if (changes["min-speed"] || changes["max-speed"] || changes["wheel-step"]) {
					this._updateSliderRange();
				}
				if (changes["show-value"]) {
					this._updateValueVisibility();
				}
			}
		};
		chrome.storage.onChanged.addListener(this._boundStorageChanged);

		this._boundNavFinish = () => {
			this._loadSavedSpeed().then(() => this._updateRateDisplay());
		};
		document.addEventListener("yt-navigate-finish", this._boundNavFinish);
	}

	destroy() {
		this._video.removeEventListener("ratechange", this._boundRateChange);
		chrome.storage.onChanged.removeListener(this._boundStorageChanged);
		this._display.removeEventListener("mouseenter", this._boundShowSlider);
		this._chromeControls.removeEventListener("mouseleave", this._boundHideSlider);
		this._container.removeEventListener("pointerdown", this._boundPointerDown);
		this._container.removeEventListener("pointermove", this._boundPointerMove);
		this._container.removeEventListener("pointerup", this._boundPointerUp);
		this._container.removeEventListener("pointercancel", this._boundPointerUp);
		this._container.removeEventListener("pointerleave", this._boundPointerLeave);
		if (this._container && this._container.parentNode) {
			this._container.remove();
		}
	}
	async _updateSliderRange() {
		let values = await chrome.storage.local.get({
			"min-speed": 0,
			"max-speed": 3.0,
			"wheel-step": 0.1,
		});

		this._slider.min = values["min-speed"];
		this._slider.max = values["max-speed"];
		this._slider.step = values["wheel-step"];
		this._updateSliderFill();
		this._updateIconRotation(this._video.playbackRate);
	}
	_updateRateDisplay() {
		let value = this._video.playbackRate;
		this._slider.value = value;
		this._updateSliderFill();
		this._renderRate(value);
	}
	_renderRate(value) {
		this._rateDisplay.innerText = `${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`;
		this._updateIconRotation(value);
	}
	_updateIconRotation(value) {
		const icon = this._icon;
		if (!icon) return;
		const min = parseFloat(this._slider.min);
		const max = parseFloat(this._slider.max);
		let angle;
		if (value <= 1) {
			const span = 1 - min;
			angle = span > 0 ? -90 * ((1 - value) / span) : 0;
		} else {
			const span = max - 1;
			angle = span > 0 ? 180 * ((value - 1) / span) : 0;
		}
		angle = Math.max(-90, Math.min(180, angle));
		icon.style.transform = `rotate(${angle}deg) scaleX(-1)`;
	}
	_onSliderInput(e) {
		const rate = this._setPlaybackRate(parseFloat(e.target.value));
		this._slider.value = rate;
		this._updateSliderFill();
		this._renderRate(rate);
		this._saveCurrentSpeed();
	}
	// Nur oberhalb/unterhalb des Sliders klickbar + verschiebbar,
	// horizontal auf die Slider-Breite begrenzt.
	_onTrackPointerDown(e) {
		const slider = this._slider;
		if (!slider.offsetWidth || this._display.contains(e.target)) return;

		const rect = slider.getBoundingClientRect();
		if (e.clientX < rect.left || e.clientX > rect.right) return;

		e.preventDefault();
		this._container.setPointerCapture(e.pointerId);
		this._isDragging = true;
		this._setSpeedFromX(e.clientX, rect);
	}
	_onTrackPointerMove(e) {
		if (this._isDragging) {
			this._setSpeedFromX(e.clientX, this._slider.getBoundingClientRect());
			return;
		}
		const rect = this._slider.getBoundingClientRect();
		const canInteract = e.clientX >= rect.left && e.clientX <= rect.right;
		this._container.style.cursor = canInteract ? "pointer" : "default";
	}
	_onTrackPointerUp() {
		this._isDragging = false;
	}
	_setSpeedFromX(clientX, rect) {
		const slider = this._slider;
		const x = Math.max(rect.left, Math.min(rect.right, clientX));
		const min = parseFloat(slider.min);
		const max = parseFloat(slider.max);
		const step = parseFloat(slider.step) || 0.1;
		const pct = (x - rect.left) / rect.width;

		let newRate = min + pct * (max - min);
		newRate = Math.round(newRate / step) * step;
		newRate = Math.max(min, Math.min(max, newRate));

		newRate = this._setPlaybackRate(newRate);
		slider.value = newRate;
		this._updateSliderFill();
		this._renderRate(newRate);
		this._saveCurrentSpeed();
	}
	_updateSliderFill() {
		const min = parseFloat(this._slider.min);
		const max = parseFloat(this._slider.max);
		const val = parseFloat(this._slider.value);
		const pct = max !== min ? ((val - min) / (max - min)) * 100 : 0;
		this._slider.style.setProperty("--fill", `${pct}%`);
	}
	_onSliderWheel(e) {
		e.preventDefault();

		chrome.storage.local.get({ "wheel-step": 0.1 }).then((values) => {
			const step = values["wheel-step"];
			const delta = e.deltaY > 0 ? -step : step;

			let newRate = parseFloat(this._slider.value) + delta;
			newRate = Math.max(parseFloat(this._slider.min), Math.min(parseFloat(this._slider.max), newRate));

			newRate = this._setPlaybackRate(newRate);
			this._slider.value = newRate;
			this._updateRateDisplay();
			this._saveCurrentSpeed();
		});
	}
	_onRdisplayClick(e) {
		this._setPlaybackRate(1.0);
		this._saveCurrentSpeed();
	}
	async _updateControlVisibility() {
		let values = await chrome.storage.local.get({ "show-slider": true });
		this._slider.style.display = values["show-slider"] ? "block" : "none";
	}
	async _updateValueVisibility() {
		let values = await chrome.storage.local.get({ "show-value": true });
		this._rateDisplay.style.display = values["show-value"] ? "" : "none";
	}
	_insert() {
		let timeDisplay = this._controlsContainer.querySelector(".ytp-time-display");
		if (timeDisplay) {
			timeDisplay.insertAdjacentElement("afterend", this._container);
			return true;
		}

		this._controlsContainer.appendChild(this._container);
		return true;
	}
}

let init = () => {
	/**
	 * @type {(videoElement: HTMLVideoElement, controlsContainer: Element)}
	 */
	let currentInstance = null;
	/** @type {HTMLVideoElement|null} */
	let lastVideo = null;

	let onNewPlayer = (video, controlsContainer) => {
		console.debug(
			"[YouTube Playback Speed Control] Identified elements, initializing controls…",
			video,
			controlsContainer
		);
		if (video === lastVideo) return;
		lastVideo = video;
		if (currentInstance) currentInstance.destroy();
		currentInstance = new Instance(video, controlsContainer);
	};
	new NormalPlayerObserver(onNewPlayer);
	new ShortsPlayerObserver(onNewPlayer);

	const rebuildObserver = new MutationObserver(() => {
		const video = document.querySelector("video");
		const vcLeft = document.querySelector(".ytp-left-controls");
		if (video && vcLeft) {
			onNewPlayer(video, vcLeft);
		}
	});
	rebuildObserver.observe(document.body, { childList: true, subtree: true });
};
init();
