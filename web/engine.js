// One in-memory referee per host. The shared rules use generators for pending
// decisions. Replaying accepted inputs, timestamps and random draws reconstructs
// their continuations after the host refreshes, without sending the journal.
window.createAvalonTable = function(saved) {
  'use strict';
  const modules = Object.create(null);
  const pool = new Uint32Array(1);
  let event, index;
  const Date = {now:()=>event?.at ?? globalThis.Date.now()};
  function record(make) {
    if(index === event.r.length) event.r.push(make());
    return event.r[index++];
  }
  const rng = {
    randomInt(min,max) {
      if (max===undefined) {max=min;min=0}
      const width=max-min, bound=Math.floor(4294967296/width)*width;
      return record(()=>{
        do { crypto.getRandomValues(pool) } while(pool[0]>=bound);
        return min+pool[0]%width;
      });
    },
    randomUUID() {
      return record(()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join(''));
    }
  };
  const cache = {'node:crypto':rng};
  function load(name) {
    if (cache[name]) return cache[name];
    const module={exports:{}};
    modules[name](load,module);
    return cache[name]=module.exports;
  }
  modules["./QR8bitByte"] = function(require,module){
var QRMode = require('./QRMode');

function QR8bitByte(data) {
	this.mode = QRMode.MODE_8BIT_BYTE;
	this.data = data;
}

QR8bitByte.prototype = {

	getLength : function() {
		return this.data.length;
	},

	write : function(buffer) {
		for (var i = 0; i < this.data.length; i++) {
			// not JIS ...
			buffer.put(this.data.charCodeAt(i), 8);
		}
	}
};

module.exports = QR8bitByte;
};
modules["./QRBitBuffer"] = function(require,module){
function QRBitBuffer() {
	this.buffer = [];
	this.length = 0;
}

QRBitBuffer.prototype = {

	get : function(index) {
		var bufIndex = Math.floor(index / 8);
		return ( (this.buffer[bufIndex] >>> (7 - index % 8) ) & 1) == 1;
	},

	put : function(num, length) {
		for (var i = 0; i < length; i++) {
			this.putBit( ( (num >>> (length - i - 1) ) & 1) == 1);
		}
	},

	getLengthInBits : function() {
		return this.length;
	},

	putBit : function(bit) {

		var bufIndex = Math.floor(this.length / 8);
		if (this.buffer.length <= bufIndex) {
			this.buffer.push(0);
		}

		if (bit) {
			this.buffer[bufIndex] |= (0x80 >>> (this.length % 8) );
		}

		this.length++;
	}
};

module.exports = QRBitBuffer;
};
modules["./QRErrorCorrectLevel"] = function(require,module){
module.exports = {
	L : 1,
	M : 0,
	Q : 3,
	H : 2
};
};
modules["./QRMaskPattern"] = function(require,module){
module.exports = {
	PATTERN000 : 0,
	PATTERN001 : 1,
	PATTERN010 : 2,
	PATTERN011 : 3,
	PATTERN100 : 4,
	PATTERN101 : 5,
	PATTERN110 : 6,
	PATTERN111 : 7
};
};
modules["./QRMath"] = function(require,module){
var QRMath = {

	glog : function(n) {

		if (n < 1) {
			throw new Error("glog(" + n + ")");
		}

		return QRMath.LOG_TABLE[n];
	},

	gexp : function(n) {

		while (n < 0) {
			n += 255;
		}

		while (n >= 256) {
			n -= 255;
		}

		return QRMath.EXP_TABLE[n];
	},

	EXP_TABLE : new Array(256),

	LOG_TABLE : new Array(256)

};

for (var i = 0; i < 8; i++) {
	QRMath.EXP_TABLE[i] = 1 << i;
}
for (var i = 8; i < 256; i++) {
	QRMath.EXP_TABLE[i] = QRMath.EXP_TABLE[i - 4]
		^ QRMath.EXP_TABLE[i - 5]
		^ QRMath.EXP_TABLE[i - 6]
		^ QRMath.EXP_TABLE[i - 8];
}
for (var i = 0; i < 255; i++) {
	QRMath.LOG_TABLE[QRMath.EXP_TABLE[i] ] = i;
}

module.exports = QRMath;
};
modules["./QRMode"] = function(require,module){
module.exports = {
    MODE_NUMBER :       1 << 0,
    MODE_ALPHA_NUM :    1 << 1,
    MODE_8BIT_BYTE :    1 << 2,
    MODE_KANJI :        1 << 3
};
};
modules["./QRPolynomial"] = function(require,module){
var QRMath = require('./QRMath');

function QRPolynomial(num, shift) {
	if (num.length === undefined) {
		throw new Error(num.length + "/" + shift);
	}

	var offset = 0;

	while (offset < num.length && num[offset] === 0) {
		offset++;
	}

	this.num = new Array(num.length - offset + shift);
	for (var i = 0; i < num.length - offset; i++) {
		this.num[i] = num[i + offset];
	}
}

QRPolynomial.prototype = {

	get : function(index) {
		return this.num[index];
	},

	getLength : function() {
		return this.num.length;
	},

	multiply : function(e) {

		var num = new Array(this.getLength() + e.getLength() - 1);

		for (var i = 0; i < this.getLength(); i++) {
			for (var j = 0; j < e.getLength(); j++) {
				num[i + j] ^= QRMath.gexp(QRMath.glog(this.get(i) ) + QRMath.glog(e.get(j) ) );
			}
		}

		return new QRPolynomial(num, 0);
	},

	mod : function(e) {

		if (this.getLength() - e.getLength() < 0) {
			return this;
		}

		var ratio = QRMath.glog(this.get(0) ) - QRMath.glog(e.get(0) );

		var num = new Array(this.getLength() );

		for (var i = 0; i < this.getLength(); i++) {
			num[i] = this.get(i);
		}

		for (var x = 0; x < e.getLength(); x++) {
			num[x] ^= QRMath.gexp(QRMath.glog(e.get(x) ) + ratio);
		}

		// recursive call
		return new QRPolynomial(num, 0).mod(e);
	}
};

module.exports = QRPolynomial;
};
modules["./QRRSBlock"] = function(require,module){
var QRErrorCorrectLevel = require('./QRErrorCorrectLevel');

function QRRSBlock(totalCount, dataCount) {
	this.totalCount = totalCount;
	this.dataCount  = dataCount;
}

QRRSBlock.RS_BLOCK_TABLE = [

	// L
	// M
	// Q
	// H

	// 1
	[1, 26, 19],
	[1, 26, 16],
	[1, 26, 13],
	[1, 26, 9],

	// 2
	[1, 44, 34],
	[1, 44, 28],
	[1, 44, 22],
	[1, 44, 16],

	// 3
	[1, 70, 55],
	[1, 70, 44],
	[2, 35, 17],
	[2, 35, 13],

	// 4
	[1, 100, 80],
	[2, 50, 32],
	[2, 50, 24],
	[4, 25, 9],

	// 5
	[1, 134, 108],
	[2, 67, 43],
	[2, 33, 15, 2, 34, 16],
	[2, 33, 11, 2, 34, 12],

	// 6
	[2, 86, 68],
	[4, 43, 27],
	[4, 43, 19],
	[4, 43, 15],

	// 7
	[2, 98, 78],
	[4, 49, 31],
	[2, 32, 14, 4, 33, 15],
	[4, 39, 13, 1, 40, 14],

	// 8
	[2, 121, 97],
	[2, 60, 38, 2, 61, 39],
	[4, 40, 18, 2, 41, 19],
	[4, 40, 14, 2, 41, 15],

	// 9
	[2, 146, 116],
	[3, 58, 36, 2, 59, 37],
	[4, 36, 16, 4, 37, 17],
	[4, 36, 12, 4, 37, 13],

	// 10
	[2, 86, 68, 2, 87, 69],
	[4, 69, 43, 1, 70, 44],
	[6, 43, 19, 2, 44, 20],
	[6, 43, 15, 2, 44, 16],

	// 11
	[4, 101, 81],
	[1, 80, 50, 4, 81, 51],
	[4, 50, 22, 4, 51, 23],
	[3, 36, 12, 8, 37, 13],

	// 12
	[2, 116, 92, 2, 117, 93],
	[6, 58, 36, 2, 59, 37],
	[4, 46, 20, 6, 47, 21],
	[7, 42, 14, 4, 43, 15],

	// 13
	[4, 133, 107],
	[8, 59, 37, 1, 60, 38],
	[8, 44, 20, 4, 45, 21],
	[12, 33, 11, 4, 34, 12],

	// 14
	[3, 145, 115, 1, 146, 116],
	[4, 64, 40, 5, 65, 41],
	[11, 36, 16, 5, 37, 17],
	[11, 36, 12, 5, 37, 13],

	// 15
	[5, 109, 87, 1, 110, 88],
	[5, 65, 41, 5, 66, 42],
	[5, 54, 24, 7, 55, 25],
	[11, 36, 12],

	// 16
	[5, 122, 98, 1, 123, 99],
	[7, 73, 45, 3, 74, 46],
	[15, 43, 19, 2, 44, 20],
	[3, 45, 15, 13, 46, 16],

	// 17
	[1, 135, 107, 5, 136, 108],
	[10, 74, 46, 1, 75, 47],
	[1, 50, 22, 15, 51, 23],
	[2, 42, 14, 17, 43, 15],

	// 18
	[5, 150, 120, 1, 151, 121],
	[9, 69, 43, 4, 70, 44],
	[17, 50, 22, 1, 51, 23],
	[2, 42, 14, 19, 43, 15],

	// 19
	[3, 141, 113, 4, 142, 114],
	[3, 70, 44, 11, 71, 45],
	[17, 47, 21, 4, 48, 22],
	[9, 39, 13, 16, 40, 14],

	// 20
	[3, 135, 107, 5, 136, 108],
	[3, 67, 41, 13, 68, 42],
	[15, 54, 24, 5, 55, 25],
	[15, 43, 15, 10, 44, 16],

	// 21
	[4, 144, 116, 4, 145, 117],
	[17, 68, 42],
	[17, 50, 22, 6, 51, 23],
	[19, 46, 16, 6, 47, 17],

	// 22
	[2, 139, 111, 7, 140, 112],
	[17, 74, 46],
	[7, 54, 24, 16, 55, 25],
	[34, 37, 13],

	// 23
	[4, 151, 121, 5, 152, 122],
	[4, 75, 47, 14, 76, 48],
	[11, 54, 24, 14, 55, 25],
	[16, 45, 15, 14, 46, 16],

	// 24
	[6, 147, 117, 4, 148, 118],
	[6, 73, 45, 14, 74, 46],
	[11, 54, 24, 16, 55, 25],
	[30, 46, 16, 2, 47, 17],

	// 25
	[8, 132, 106, 4, 133, 107],
	[8, 75, 47, 13, 76, 48],
	[7, 54, 24, 22, 55, 25],
	[22, 45, 15, 13, 46, 16],

	// 26
	[10, 142, 114, 2, 143, 115],
	[19, 74, 46, 4, 75, 47],
	[28, 50, 22, 6, 51, 23],
	[33, 46, 16, 4, 47, 17],

	// 27
	[8, 152, 122, 4, 153, 123],
	[22, 73, 45, 3, 74, 46],
	[8, 53, 23, 26, 54, 24],
	[12, 45, 15, 28, 46, 16],

	// 28
	[3, 147, 117, 10, 148, 118],
	[3, 73, 45, 23, 74, 46],
	[4, 54, 24, 31, 55, 25],
	[11, 45, 15, 31, 46, 16],

	// 29
	[7, 146, 116, 7, 147, 117],
	[21, 73, 45, 7, 74, 46],
	[1, 53, 23, 37, 54, 24],
	[19, 45, 15, 26, 46, 16],

	// 30
	[5, 145, 115, 10, 146, 116],
	[19, 75, 47, 10, 76, 48],
	[15, 54, 24, 25, 55, 25],
	[23, 45, 15, 25, 46, 16],

	// 31
	[13, 145, 115, 3, 146, 116],
	[2, 74, 46, 29, 75, 47],
	[42, 54, 24, 1, 55, 25],
	[23, 45, 15, 28, 46, 16],

	// 32
	[17, 145, 115],
	[10, 74, 46, 23, 75, 47],
	[10, 54, 24, 35, 55, 25],
	[19, 45, 15, 35, 46, 16],

	// 33
	[17, 145, 115, 1, 146, 116],
	[14, 74, 46, 21, 75, 47],
	[29, 54, 24, 19, 55, 25],
	[11, 45, 15, 46, 46, 16],

	// 34
	[13, 145, 115, 6, 146, 116],
	[14, 74, 46, 23, 75, 47],
	[44, 54, 24, 7, 55, 25],
	[59, 46, 16, 1, 47, 17],

	// 35
	[12, 151, 121, 7, 152, 122],
	[12, 75, 47, 26, 76, 48],
	[39, 54, 24, 14, 55, 25],
	[22, 45, 15, 41, 46, 16],

	// 36
	[6, 151, 121, 14, 152, 122],
	[6, 75, 47, 34, 76, 48],
	[46, 54, 24, 10, 55, 25],
	[2, 45, 15, 64, 46, 16],

	// 37
	[17, 152, 122, 4, 153, 123],
	[29, 74, 46, 14, 75, 47],
	[49, 54, 24, 10, 55, 25],
	[24, 45, 15, 46, 46, 16],

	// 38
	[4, 152, 122, 18, 153, 123],
	[13, 74, 46, 32, 75, 47],
	[48, 54, 24, 14, 55, 25],
	[42, 45, 15, 32, 46, 16],

	// 39
	[20, 147, 117, 4, 148, 118],
	[40, 75, 47, 7, 76, 48],
	[43, 54, 24, 22, 55, 25],
	[10, 45, 15, 67, 46, 16],

	// 40
	[19, 148, 118, 6, 149, 119],
	[18, 75, 47, 31, 76, 48],
	[34, 54, 24, 34, 55, 25],
	[20, 45, 15, 61, 46, 16]
];

QRRSBlock.getRSBlocks = function(typeNumber, errorCorrectLevel) {

	var rsBlock = QRRSBlock.getRsBlockTable(typeNumber, errorCorrectLevel);

	if (rsBlock === undefined) {
		throw new Error("bad rs block @ typeNumber:" + typeNumber + "/errorCorrectLevel:" + errorCorrectLevel);
	}

	var length = rsBlock.length / 3;

	var list = [];

	for (var i = 0; i < length; i++) {

		var count = rsBlock[i * 3 + 0];
		var totalCount = rsBlock[i * 3 + 1];
		var dataCount  = rsBlock[i * 3 + 2];

		for (var j = 0; j < count; j++) {
			list.push(new QRRSBlock(totalCount, dataCount) );
		}
	}

	return list;
};

QRRSBlock.getRsBlockTable = function(typeNumber, errorCorrectLevel) {

	switch(errorCorrectLevel) {
	case QRErrorCorrectLevel.L :
		return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 0];
	case QRErrorCorrectLevel.M :
		return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 1];
	case QRErrorCorrectLevel.Q :
		return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 2];
	case QRErrorCorrectLevel.H :
		return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 3];
	default :
		return undefined;
	}
};

module.exports = QRRSBlock;
};
modules["./QRUtil"] = function(require,module){
var QRMode = require('./QRMode');
var QRPolynomial = require('./QRPolynomial');
var QRMath = require('./QRMath');
var QRMaskPattern = require('./QRMaskPattern');

var QRUtil = {

    PATTERN_POSITION_TABLE : [
        [],
        [6, 18],
        [6, 22],
        [6, 26],
        [6, 30],
        [6, 34],
        [6, 22, 38],
        [6, 24, 42],
        [6, 26, 46],
        [6, 28, 50],
        [6, 30, 54],
        [6, 32, 58],
        [6, 34, 62],
        [6, 26, 46, 66],
        [6, 26, 48, 70],
        [6, 26, 50, 74],
        [6, 30, 54, 78],
        [6, 30, 56, 82],
        [6, 30, 58, 86],
        [6, 34, 62, 90],
        [6, 28, 50, 72, 94],
        [6, 26, 50, 74, 98],
        [6, 30, 54, 78, 102],
        [6, 28, 54, 80, 106],
        [6, 32, 58, 84, 110],
        [6, 30, 58, 86, 114],
        [6, 34, 62, 90, 118],
        [6, 26, 50, 74, 98, 122],
        [6, 30, 54, 78, 102, 126],
        [6, 26, 52, 78, 104, 130],
        [6, 30, 56, 82, 108, 134],
        [6, 34, 60, 86, 112, 138],
        [6, 30, 58, 86, 114, 142],
        [6, 34, 62, 90, 118, 146],
        [6, 30, 54, 78, 102, 126, 150],
        [6, 24, 50, 76, 102, 128, 154],
        [6, 28, 54, 80, 106, 132, 158],
        [6, 32, 58, 84, 110, 136, 162],
        [6, 26, 54, 82, 110, 138, 166],
        [6, 30, 58, 86, 114, 142, 170]
    ],

    G15 : (1 << 10) | (1 << 8) | (1 << 5) | (1 << 4) | (1 << 2) | (1 << 1) | (1 << 0),
    G18 : (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 5) | (1 << 2) | (1 << 0),
    G15_MASK : (1 << 14) | (1 << 12) | (1 << 10)    | (1 << 4) | (1 << 1),

    getBCHTypeInfo : function(data) {
        var d = data << 10;
        while (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G15) >= 0) {
            d ^= (QRUtil.G15 << (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G15) ) );
        }
        return ( (data << 10) | d) ^ QRUtil.G15_MASK;
    },

    getBCHTypeNumber : function(data) {
        var d = data << 12;
        while (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G18) >= 0) {
            d ^= (QRUtil.G18 << (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G18) ) );
        }
        return (data << 12) | d;
    },

    getBCHDigit : function(data) {

        var digit = 0;

        while (data !== 0) {
            digit++;
            data >>>= 1;
        }

        return digit;
    },

    getPatternPosition : function(typeNumber) {
        return QRUtil.PATTERN_POSITION_TABLE[typeNumber - 1];
    },

    getMask : function(maskPattern, i, j) {

        switch (maskPattern) {

        case QRMaskPattern.PATTERN000 : return (i + j) % 2 === 0;
        case QRMaskPattern.PATTERN001 : return i % 2 === 0;
        case QRMaskPattern.PATTERN010 : return j % 3 === 0;
        case QRMaskPattern.PATTERN011 : return (i + j) % 3 === 0;
        case QRMaskPattern.PATTERN100 : return (Math.floor(i / 2) + Math.floor(j / 3) ) % 2 === 0;
        case QRMaskPattern.PATTERN101 : return (i * j) % 2 + (i * j) % 3 === 0;
        case QRMaskPattern.PATTERN110 : return ( (i * j) % 2 + (i * j) % 3) % 2 === 0;
        case QRMaskPattern.PATTERN111 : return ( (i * j) % 3 + (i + j) % 2) % 2 === 0;

        default :
            throw new Error("bad maskPattern:" + maskPattern);
        }
    },

    getErrorCorrectPolynomial : function(errorCorrectLength) {

        var a = new QRPolynomial([1], 0);

        for (var i = 0; i < errorCorrectLength; i++) {
            a = a.multiply(new QRPolynomial([1, QRMath.gexp(i)], 0) );
        }

        return a;
    },

    getLengthInBits : function(mode, type) {

        if (1 <= type && type < 10) {

            // 1 - 9

            switch(mode) {
            case QRMode.MODE_NUMBER     : return 10;
            case QRMode.MODE_ALPHA_NUM  : return 9;
            case QRMode.MODE_8BIT_BYTE  : return 8;
            case QRMode.MODE_KANJI      : return 8;
            default :
                throw new Error("mode:" + mode);
            }

        } else if (type < 27) {

            // 10 - 26

            switch(mode) {
            case QRMode.MODE_NUMBER     : return 12;
            case QRMode.MODE_ALPHA_NUM  : return 11;
            case QRMode.MODE_8BIT_BYTE  : return 16;
            case QRMode.MODE_KANJI      : return 10;
            default :
                throw new Error("mode:" + mode);
            }

        } else if (type < 41) {

            // 27 - 40

            switch(mode) {
            case QRMode.MODE_NUMBER     : return 14;
            case QRMode.MODE_ALPHA_NUM  : return 13;
            case QRMode.MODE_8BIT_BYTE  : return 16;
            case QRMode.MODE_KANJI      : return 12;
            default :
                throw new Error("mode:" + mode);
            }

        } else {
            throw new Error("type:" + type);
        }
    },

    getLostPoint : function(qrCode) {

        var moduleCount = qrCode.getModuleCount();
        var lostPoint = 0;
        var row = 0;
        var col = 0;


        // LEVEL1

        for (row = 0; row < moduleCount; row++) {

            for (col = 0; col < moduleCount; col++) {

                var sameCount = 0;
                var dark = qrCode.isDark(row, col);

                for (var r = -1; r <= 1; r++) {

                    if (row + r < 0 || moduleCount <= row + r) {
                        continue;
                    }

                    for (var c = -1; c <= 1; c++) {

                        if (col + c < 0 || moduleCount <= col + c) {
                            continue;
                        }

                        if (r === 0 && c === 0) {
                            continue;
                        }

                        if (dark === qrCode.isDark(row + r, col + c) ) {
                            sameCount++;
                        }
                    }
                }

                if (sameCount > 5) {
                    lostPoint += (3 + sameCount - 5);
                }
            }
        }

        // LEVEL2

        for (row = 0; row < moduleCount - 1; row++) {
            for (col = 0; col < moduleCount - 1; col++) {
                var count = 0;
                if (qrCode.isDark(row,     col    ) ) count++;
                if (qrCode.isDark(row + 1, col    ) ) count++;
                if (qrCode.isDark(row,     col + 1) ) count++;
                if (qrCode.isDark(row + 1, col + 1) ) count++;
                if (count === 0 || count === 4) {
                    lostPoint += 3;
                }
            }
        }

        // LEVEL3

        for (row = 0; row < moduleCount; row++) {
            for (col = 0; col < moduleCount - 6; col++) {
                if (qrCode.isDark(row, col) &&
                        !qrCode.isDark(row, col + 1) &&
                         qrCode.isDark(row, col + 2) &&
                         qrCode.isDark(row, col + 3) &&
                         qrCode.isDark(row, col + 4) &&
                        !qrCode.isDark(row, col + 5) &&
                         qrCode.isDark(row, col + 6) ) {
                    lostPoint += 40;
                }
            }
        }

        for (col = 0; col < moduleCount; col++) {
            for (row = 0; row < moduleCount - 6; row++) {
                if (qrCode.isDark(row, col) &&
                        !qrCode.isDark(row + 1, col) &&
                         qrCode.isDark(row + 2, col) &&
                         qrCode.isDark(row + 3, col) &&
                         qrCode.isDark(row + 4, col) &&
                        !qrCode.isDark(row + 5, col) &&
                         qrCode.isDark(row + 6, col) ) {
                    lostPoint += 40;
                }
            }
        }

        // LEVEL4

        var darkCount = 0;

        for (col = 0; col < moduleCount; col++) {
            for (row = 0; row < moduleCount; row++) {
                if (qrCode.isDark(row, col) ) {
                    darkCount++;
                }
            }
        }

        var ratio = Math.abs(100 * darkCount / moduleCount / moduleCount - 50) / 5;
        lostPoint += ratio * 10;

        return lostPoint;
    }

};

module.exports = QRUtil;
};
modules["./vendor/QRCode"] = function(require,module){
//---------------------------------------------------------------------
// QRCode for JavaScript
//
// Copyright (c) 2009 Kazuhiko Arase
//
// URL: http://www.d-project.com/
//
// Licensed under the MIT license:
//   http://www.opensource.org/licenses/mit-license.php
//
// The word "QR Code" is registered trademark of
// DENSO WAVE INCORPORATED
//   http://www.denso-wave.com/qrcode/faqpatent-e.html
//
//---------------------------------------------------------------------
// Modified to work in node for this project (and some refactoring)
//---------------------------------------------------------------------

var QR8bitByte = require('./QR8bitByte');
var QRUtil = require('./QRUtil');
var QRPolynomial = require('./QRPolynomial');
var QRRSBlock = require('./QRRSBlock');
var QRBitBuffer = require('./QRBitBuffer');

function QRCode(typeNumber, errorCorrectLevel) {
	this.typeNumber = typeNumber;
	this.errorCorrectLevel = errorCorrectLevel;
	this.modules = null;
	this.moduleCount = 0;
	this.dataCache = null;
	this.dataList = [];
}

QRCode.prototype = {

	addData : function(data) {
		var newData = new QR8bitByte(data);
		this.dataList.push(newData);
		this.dataCache = null;
	},

	isDark : function(row, col) {
		if (row < 0 || this.moduleCount <= row || col < 0 || this.moduleCount <= col) {
			throw new Error(row + "," + col);
		}
		return this.modules[row][col];
	},

	getModuleCount : function() {
		return this.moduleCount;
	},

	make : function() {
		// Calculate automatically typeNumber if provided is < 1
		if (this.typeNumber < 1 ){
			var typeNumber = 1;
			for (typeNumber = 1; typeNumber < 40; typeNumber++) {
				var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, this.errorCorrectLevel);

				var buffer = new QRBitBuffer();
				var totalDataCount = 0;
				for (var i = 0; i < rsBlocks.length; i++) {
					totalDataCount += rsBlocks[i].dataCount;
				}

				for (var x = 0; x < this.dataList.length; x++) {
					var data = this.dataList[x];
					buffer.put(data.mode, 4);
					buffer.put(data.getLength(), QRUtil.getLengthInBits(data.mode, typeNumber) );
					data.write(buffer);
				}
				if (buffer.getLengthInBits() <= totalDataCount * 8)
					break;
			}
			this.typeNumber = typeNumber;
		}
		this.makeImpl(false, this.getBestMaskPattern() );
	},

	makeImpl : function(test, maskPattern) {

		this.moduleCount = this.typeNumber * 4 + 17;
		this.modules = new Array(this.moduleCount);

		for (var row = 0; row < this.moduleCount; row++) {

			this.modules[row] = new Array(this.moduleCount);

			for (var col = 0; col < this.moduleCount; col++) {
				this.modules[row][col] = null;//(col + row) % 3;
			}
		}

		this.setupPositionProbePattern(0, 0);
		this.setupPositionProbePattern(this.moduleCount - 7, 0);
		this.setupPositionProbePattern(0, this.moduleCount - 7);
		this.setupPositionAdjustPattern();
		this.setupTimingPattern();
		this.setupTypeInfo(test, maskPattern);

		if (this.typeNumber >= 7) {
			this.setupTypeNumber(test);
		}

		if (this.dataCache === null) {
			this.dataCache = QRCode.createData(this.typeNumber, this.errorCorrectLevel, this.dataList);
		}

		this.mapData(this.dataCache, maskPattern);
	},

	setupPositionProbePattern : function(row, col)  {

		for (var r = -1; r <= 7; r++) {

			if (row + r <= -1 || this.moduleCount <= row + r) continue;

			for (var c = -1; c <= 7; c++) {

				if (col + c <= -1 || this.moduleCount <= col + c) continue;

				if ( (0 <= r && r <= 6 && (c === 0 || c === 6) ) ||
                     (0 <= c && c <= 6 && (r === 0 || r === 6) ) ||
                     (2 <= r && r <= 4 && 2 <= c && c <= 4) ) {
					this.modules[row + r][col + c] = true;
				} else {
					this.modules[row + r][col + c] = false;
				}
			}
		}
	},

	getBestMaskPattern : function() {

		var minLostPoint = 0;
		var pattern = 0;

		for (var i = 0; i < 8; i++) {

			this.makeImpl(true, i);

			var lostPoint = QRUtil.getLostPoint(this);

			if (i === 0 || minLostPoint >  lostPoint) {
				minLostPoint = lostPoint;
				pattern = i;
			}
		}

		return pattern;
	},

	createMovieClip : function(target_mc, instance_name, depth) {

		var qr_mc = target_mc.createEmptyMovieClip(instance_name, depth);
		var cs = 1;

		this.make();

		for (var row = 0; row < this.modules.length; row++) {

			var y = row * cs;

			for (var col = 0; col < this.modules[row].length; col++) {

				var x = col * cs;
				var dark = this.modules[row][col];

				if (dark) {
					qr_mc.beginFill(0, 100);
					qr_mc.moveTo(x, y);
					qr_mc.lineTo(x + cs, y);
					qr_mc.lineTo(x + cs, y + cs);
					qr_mc.lineTo(x, y + cs);
					qr_mc.endFill();
				}
			}
		}

		return qr_mc;
	},

	setupTimingPattern : function() {

		for (var r = 8; r < this.moduleCount - 8; r++) {
			if (this.modules[r][6] !== null) {
				continue;
			}
			this.modules[r][6] = (r % 2 === 0);
		}

		for (var c = 8; c < this.moduleCount - 8; c++) {
			if (this.modules[6][c] !== null) {
				continue;
			}
			this.modules[6][c] = (c % 2 === 0);
		}
	},

	setupPositionAdjustPattern : function() {

		var pos = QRUtil.getPatternPosition(this.typeNumber);

		for (var i = 0; i < pos.length; i++) {

			for (var j = 0; j < pos.length; j++) {

				var row = pos[i];
				var col = pos[j];

				if (this.modules[row][col] !== null) {
					continue;
				}

				for (var r = -2; r <= 2; r++) {

					for (var c = -2; c <= 2; c++) {

						if (Math.abs(r) === 2 ||
                            Math.abs(c) === 2 ||
                            (r === 0 && c === 0) ) {
							this.modules[row + r][col + c] = true;
						} else {
							this.modules[row + r][col + c] = false;
						}
					}
				}
			}
		}
	},

	setupTypeNumber : function(test) {

		var bits = QRUtil.getBCHTypeNumber(this.typeNumber);
        var mod;

		for (var i = 0; i < 18; i++) {
			mod = (!test && ( (bits >> i) & 1) === 1);
			this.modules[Math.floor(i / 3)][i % 3 + this.moduleCount - 8 - 3] = mod;
		}

		for (var x = 0; x < 18; x++) {
			mod = (!test && ( (bits >> x) & 1) === 1);
			this.modules[x % 3 + this.moduleCount - 8 - 3][Math.floor(x / 3)] = mod;
		}
	},

	setupTypeInfo : function(test, maskPattern) {

		var data = (this.errorCorrectLevel << 3) | maskPattern;
		var bits = QRUtil.getBCHTypeInfo(data);
        var mod;

		// vertical
		for (var v = 0; v < 15; v++) {

			mod = (!test && ( (bits >> v) & 1) === 1);

			if (v < 6) {
				this.modules[v][8] = mod;
			} else if (v < 8) {
				this.modules[v + 1][8] = mod;
			} else {
				this.modules[this.moduleCount - 15 + v][8] = mod;
			}
		}

		// horizontal
		for (var h = 0; h < 15; h++) {

			mod = (!test && ( (bits >> h) & 1) === 1);

			if (h < 8) {
				this.modules[8][this.moduleCount - h - 1] = mod;
			} else if (h < 9) {
				this.modules[8][15 - h - 1 + 1] = mod;
			} else {
				this.modules[8][15 - h - 1] = mod;
			}
		}

		// fixed module
		this.modules[this.moduleCount - 8][8] = (!test);

	},

	mapData : function(data, maskPattern) {

		var inc = -1;
		var row = this.moduleCount - 1;
		var bitIndex = 7;
		var byteIndex = 0;

		for (var col = this.moduleCount - 1; col > 0; col -= 2) {

			if (col === 6) col--;

			while (true) {

				for (var c = 0; c < 2; c++) {

					if (this.modules[row][col - c] === null) {

						var dark = false;

						if (byteIndex < data.length) {
							dark = ( ( (data[byteIndex] >>> bitIndex) & 1) === 1);
						}

						var mask = QRUtil.getMask(maskPattern, row, col - c);

						if (mask) {
							dark = !dark;
						}

						this.modules[row][col - c] = dark;
						bitIndex--;

						if (bitIndex === -1) {
							byteIndex++;
							bitIndex = 7;
						}
					}
				}

				row += inc;

				if (row < 0 || this.moduleCount <= row) {
					row -= inc;
					inc = -inc;
					break;
				}
			}
		}

	}

};

QRCode.PAD0 = 0xEC;
QRCode.PAD1 = 0x11;

QRCode.createData = function(typeNumber, errorCorrectLevel, dataList) {

	var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, errorCorrectLevel);

	var buffer = new QRBitBuffer();

	for (var i = 0; i < dataList.length; i++) {
		var data = dataList[i];
		buffer.put(data.mode, 4);
		buffer.put(data.getLength(), QRUtil.getLengthInBits(data.mode, typeNumber) );
		data.write(buffer);
	}

	// calc num max data.
	var totalDataCount = 0;
	for (var x = 0; x < rsBlocks.length; x++) {
		totalDataCount += rsBlocks[x].dataCount;
	}

	if (buffer.getLengthInBits() > totalDataCount * 8) {
		throw new Error("code length overflow. (" +
            buffer.getLengthInBits() +
            ">" +
            totalDataCount * 8 +
            ")");
	}

	// end code
	if (buffer.getLengthInBits() + 4 <= totalDataCount * 8) {
		buffer.put(0, 4);
	}

	// padding
	while (buffer.getLengthInBits() % 8 !== 0) {
		buffer.putBit(false);
	}

	// padding
	while (true) {

		if (buffer.getLengthInBits() >= totalDataCount * 8) {
			break;
		}
		buffer.put(QRCode.PAD0, 8);

		if (buffer.getLengthInBits() >= totalDataCount * 8) {
			break;
		}
		buffer.put(QRCode.PAD1, 8);
	}

	return QRCode.createBytes(buffer, rsBlocks);
};

QRCode.createBytes = function(buffer, rsBlocks) {

	var offset = 0;

	var maxDcCount = 0;
	var maxEcCount = 0;

	var dcdata = new Array(rsBlocks.length);
	var ecdata = new Array(rsBlocks.length);

	for (var r = 0; r < rsBlocks.length; r++) {

		var dcCount = rsBlocks[r].dataCount;
		var ecCount = rsBlocks[r].totalCount - dcCount;

		maxDcCount = Math.max(maxDcCount, dcCount);
		maxEcCount = Math.max(maxEcCount, ecCount);

		dcdata[r] = new Array(dcCount);

		for (var i = 0; i < dcdata[r].length; i++) {
			dcdata[r][i] = 0xff & buffer.buffer[i + offset];
		}
		offset += dcCount;

		var rsPoly = QRUtil.getErrorCorrectPolynomial(ecCount);
		var rawPoly = new QRPolynomial(dcdata[r], rsPoly.getLength() - 1);

		var modPoly = rawPoly.mod(rsPoly);
		ecdata[r] = new Array(rsPoly.getLength() - 1);
		for (var x = 0; x < ecdata[r].length; x++) {
            var modIndex = x + modPoly.getLength() - ecdata[r].length;
			ecdata[r][x] = (modIndex >= 0)? modPoly.get(modIndex) : 0;
		}

	}

	var totalCodeCount = 0;
	for (var y = 0; y < rsBlocks.length; y++) {
		totalCodeCount += rsBlocks[y].totalCount;
	}

	var data = new Array(totalCodeCount);
	var index = 0;

	for (var z = 0; z < maxDcCount; z++) {
		for (var s = 0; s < rsBlocks.length; s++) {
			if (z < dcdata[s].length) {
				data[index++] = dcdata[s][z];
			}
		}
	}

	for (var xx = 0; xx < maxEcCount; xx++) {
		for (var t = 0; t < rsBlocks.length; t++) {
			if (xx < ecdata[t].length) {
				data[index++] = ecdata[t][xx];
			}
		}
	}

	return data;

};

module.exports = QRCode;
};
modules["./public/data"] = function(require,module){
'use strict';
// 阿瓦隆标准规则 —— 纯逻辑，不依赖 DOM / 网络，方便测试。

const ROLES = {
  merlin:   { name: '梅林',         team: 'good', icon: '🔮', brief: '知道所有坏人（莫德雷德除外）。小心别被刺客认出来！' },
  percival: { name: '派西维尔',     team: 'good', icon: '🛡️', brief: '知道谁是梅林；但莫甘娜也会伪装成梅林出现在你眼中。' },
  servant:  { name: '亚瑟的忠臣',   team: 'good', icon: '⚔️', brief: '没有特殊信息，靠观察和推理找出坏人。' },
  assassin: { name: '刺客',         team: 'evil', icon: '🗡️', brief: '好人完成3个任务后，你可以刺杀梅林，刺中则坏人反败为胜。' },
  morgana:  { name: '莫甘娜',       team: 'evil', icon: '🌙', brief: '你在派西维尔眼中会伪装成梅林。' },
  mordred:  { name: '莫德雷德',     team: 'evil', icon: '😈', brief: '梅林看不到你。' },
  oberon:   { name: '奥伯伦',       team: 'evil', icon: '👁️', brief: '你不认识其他坏人，他们也不认识你；但梅林能看到你。' },
  minion:   { name: '莫德雷德的爪牙', team: 'evil', icon: '🦹', brief: '普通坏人，和同伴一起让任务失败。' },
};

const TEAM_NAME = { good: '正义方（好人）', evil: '邪恶方（坏人）' };

// 人数 → 好人/坏人数量、5个任务的人数
const SETUP = {
  5:  { good: 3, evil: 2, quests: [2, 3, 2, 3, 3] },
  6:  { good: 4, evil: 2, quests: [2, 3, 4, 3, 4] },
  7:  { good: 4, evil: 3, quests: [2, 3, 3, 4, 4] },
  8:  { good: 5, evil: 3, quests: [3, 4, 4, 5, 5] },
  9:  { good: 6, evil: 3, quests: [3, 4, 4, 5, 5] },
  10: { good: 6, evil: 4, quests: [3, 4, 4, 5, 5] },
};

const MIN_PLAYERS = 5;
const MAX_PLAYERS = 10;

// 第4个任务（下标3）在7人及以上时需要2张失败票才算失败
function failsNeeded(n, questIndex) {
  return n >= 7 && questIndex === 3 ? 2 : 1;
}

// 通用标准配置：按人数固定特殊角色（梅林、刺客必有，其余用忠臣 / 爪牙补齐）
//  5人：梅林 派西维尔 忠臣×1 | 莫甘娜 刺客
//  6人：梅林 派西维尔 忠臣×2 | 莫甘娜 刺客
//  7人：梅林 派西维尔 忠臣×2 | 莫甘娜 奥伯伦 刺客
//  8人：梅林 派西维尔 忠臣×3 | 莫甘娜 刺客 爪牙×1
//  9人：梅林 派西维尔 忠臣×4 | 莫德雷德 莫甘娜 刺客
// 10人：梅林 派西维尔 忠臣×4 | 莫德雷德 莫甘娜 奥伯伦 刺客
const STANDARD = {
  5: { percival: true, morgana: true, mordred: false, oberon: false },
  6: { percival: true, morgana: true, mordred: false, oberon: false },
  7: { percival: true, morgana: true, mordred: false, oberon: true },
  8: { percival: true, morgana: true, mordred: false, oberon: false },
  9: { percival: true, morgana: true, mordred: true, oberon: false },
  10: { percival: true, morgana: true, mordred: true, oberon: true },
};

function defaultSettings() {
  return { preset: true, percival: true, morgana: true, mordred: false, oberon: false, lady: false };
}

// preset=true 时角色由人数决定；湖中仙女始终由房主单独选择
function effectiveSettings(n, s) {
  if (s.preset && STANDARD[n]) return { ...s, ...STANDARD[n] };
  return s;
}

function buildRoleList(n, s) {
  const cfg = SETUP[n];
  if (!cfg) return null;
  s = effectiveSettings(n, s);
  const good = ['merlin'];
  if (s.percival) good.push('percival');
  while (good.length < cfg.good) good.push('servant');
  const evil = ['assassin'];
  if (s.morgana) evil.push('morgana');
  if (s.mordred) evil.push('mordred');
  if (s.oberon) evil.push('oberon');
  while (evil.length < cfg.evil) evil.push('minion');
  return good.concat(evil);
}

// 返回错误信息；合法时返回 null
function validateSetup(n, s) {
  if (n < MIN_PLAYERS) return `至少需要 ${MIN_PLAYERS} 名玩家（当前 ${n} 人）`;
  if (n > MAX_PLAYERS) return `最多 ${MAX_PLAYERS} 名玩家（当前 ${n} 人）`;
  const cfg = SETUP[n];
  s = effectiveSettings(n, s);
  const evilSpecial = 1 + (s.morgana ? 1 : 0) + (s.mordred ? 1 : 0) + (s.oberon ? 1 : 0);
  if (evilSpecial > cfg.evil) {
    return `${n} 人局只有 ${cfg.evil} 个坏人，但选了 ${evilSpecial} 个坏人角色（刺客${s.morgana ? '、莫甘娜' : ''}${s.mordred ? '、莫德雷德' : ''}${s.oberon ? '、奥伯伦' : ''}），请减少`;
  }
  return null;
}

const REASON_TEXT = {
  reject5: '同一轮连续 5 次组队被否决，邪恶方获胜',
  quests: '3 个任务失败，邪恶方获胜',
  merlinHit: '刺客刺中了梅林，邪恶方反败为胜',
  merlinMiss: '3 个任务成功，且刺客没有刺中梅林，正义方获胜',
};


if(typeof module!=='undefined')module.exports={ROLES, TEAM_NAME, SETUP, MIN_PLAYERS, MAX_PLAYERS, failsNeeded, STANDARD, defaultSettings, effectiveSettings, buildRoleList, validateSetup, REASON_TEXT};
};
modules["./public/en"] = function(require,module){
'use strict';
const english={
  "仅房主可为离线玩家生成恢复码": "Only the host can issue a code for an offline seat.",
  "该座位已离线，请向房主索取恢复码": "This seat is offline. Ask the host for a recovery code.",
  "恢复码无效或已过期，请让房主重新生成": "Invalid or expired code. Ask the host for a new one.",
  "该昵称仍在线。若刚换设备，请等原座位离线后再试": "Name still online. If you changed devices, wait for the old seat to go offline and retry.",
  "正在准备…": "Preparing…",
  "正在连接": "Connecting to",
  "无法连接，请确认开房手机保持游戏界面，所有人连接同一 Wi-Fi。": "Cannot connect. Keep the host iPhone on the game screen and use the same Wi-Fi.",
  "无法连接牌桌，请检查网络后重试": "Unable to reach the table. Check your connection and retry.",
  "进入房间": "Enter room",
  "创建房间": "Create room",
  "本机试玩": "Practice",
  "关闭": "Close",
  "加入房间": "Join room",
  "当前线路为": "Server ",
  "，请和房主保持一致。": ". Use the same server as the host.",
  "请使用房主分享的局域网地址，并连接同一网络。": "Use the local address from your host and join the same network.",
  "玩家昵称": "Nickname",
  "输入昵称": "Enter a name",
  "房间号": "Room code",
  "已加入电脑玩家。": "Bots have joined.",
  "可调整人数后开局。": "Adjust the seats before starting.",
  "复制邀请链接": "Copy invite link",
  "保持网页在前台，开局前核对昵称。": "Keep this tab open. Check names before starting.",
  "房主暂离时请等对方回到页面。": "If the host steps away, wait for them to return.",
  "当前浏览器无法保存进度，请勿刷新。": "This browser cannot save progress. Do not reload.",
  "房 间 号": "Room code",
  "扫码加入牌桌": "Scan to join",
  "线路": "Server",
  "本机开热点": "My hotspot",
  "手动填 IP": "Enter IP",
  "请朋友在「无线局域网 → 热点旁的 ⓘ」核对「路由器」。若与上方地址不同，点「手动填 IP」修改。": "On a guest phone, open Wi-Fi → ⓘ next to the hotspot → Router. If it differs from the address above, tap Enter IP.",
  "这台手机也在开个人热点？请朋友先连上热点，再点「本机开热点」。": "Hosting a Personal Hotspot? Connect the other phones first, then tap My hotspot.",
  "请保持此页面打开，勿刷新或锁屏。": "Keep this screen open and unlocked. Do not reload.",
  "清空": "Clear",
  "删除": "Delete",
  "更新二维码": "Update QR code",
  "重新自动识别": "Detect again",
  "本机开热点时，填朋友手机上该热点的「路由器」地址。连接 Wi-Fi 时，填开房手机的「IP 地址」。": "For your own hotspot, enter the Router shown on a guest phone. On Wi-Fi, enter the host phone’s IP address.",
  "邀请 IP 地址": "Invite IP address",
  "点下方数字填写": "Use the keypad below",
  "连上这台 iPhone 的热点后扫码": "Connect to this iPhone’s hotspot, then scan.",
  "同一 Wi-Fi 下扫码或打开邀请链接": "Scan or open the link on the same Wi-Fi.",
  "请选择邀请地址以生成二维码": "Choose an address to generate a QR code.",
  "未识别到局域网地址，请检查网络。": "No LAN address found. Check your network.",
  "当前浏览器不支持全屏": "Full screen is unavailable in this browser.",
  "请输入 4 位房间号": "Enter the four-digit room code.",
  "请输入有效的局域网 IPv4 地址": "Enter a valid local IPv4 address.",
  "请长按下方地址复制": "Press and hold the address to copy.",
  "邀请链接已复制": "Invite link copied",
  "梅林": "Merlin",
  "知道所有坏人（莫德雷德除外）。小心别被刺客认出来！": "You see Evil except Mordred. Avoid the Assassin.",
  "派西维尔": "Percival",
  "知道谁是梅林；但莫甘娜也会伪装成梅林出现在你眼中。": "You see Merlin and Morgana but cannot distinguish them.",
  "亚瑟的忠臣": "Loyal Servant",
  "没有特殊信息，靠观察和推理找出坏人。": "You have no secret information. Watch and reason carefully.",
  "刺客": "Assassin",
  "好人完成3个任务后，你可以刺杀梅林，刺中则坏人反败为胜。": "After three successful quests, identify Merlin to win for Evil.",
  "莫甘娜": "Morgana",
  "你在派西维尔眼中会伪装成梅林。": "You look like Merlin to Percival.",
  "莫德雷德": "Mordred",
  "梅林看不到你。": "Merlin cannot see you.",
  "奥伯伦": "Oberon",
  "你不认识其他坏人，他们也不认识你；但梅林能看到你。": "You do not see the other Evil players and they do not see you. Merlin sees you.",
  "莫德雷德的爪牙": "Minion",
  "普通坏人，和同伴一起让任务失败。": "Work with Evil to fail quests.",
  "正义方（好人）": "Good",
  "邪恶方（坏人）": "Evil",
  "、莫甘娜": ", Morgana",
  "、莫德雷德": ", Mordred",
  "、奥伯伦": ", Oberon",
  "同一轮连续 5 次组队被否决，邪恶方获胜": "Five teams rejected in a row. Evil wins.",
  "3 个任务失败，邪恶方获胜": "Three failed quests. Evil wins.",
  "刺客刺中了梅林，邪恶方反败为胜": "The Assassin found Merlin. Evil wins.",
  "3 个任务成功，且刺客没有刺中梅林，正义方获胜": "Three successful quests and Merlin survived. Good wins.",
  "房主已关闭房间": "The host closed the room.",
  "座位已失效，请重新加入": "Your seat expired. Join again.",
  "正在重新连接，请稍后重试": "Reconnecting. Try again shortly.",
  "房主暂时没有响应，请让房主回到游戏页面": "No response. Ask the host to return to the game.",
  "请用 Safari 打开 HTTPS 网页，或选择本机试玩": "Open the HTTPS site in Safari or choose Practice.",
  "线路连接超时，请在首页换一条线路": "Connection timed out. Choose another server on the home screen.",
  "房号分配失败，请重试": "Could not assign a room. Try again.",
  "找不到房间，请确认房号、线路以及房主是否在线": "Room not found. Check the code and server and ask the host to stay online.",
  "请重新加入房间": "Please rejoin the room.",
  "本机模式": "Practice",
  "离线版": "Offline",
  "网页联机": "Online",
  "连接中": "Connecting",
  "等待房主": "Waiting for host",
  "玩家": "Player",
  "无效操作": "Invalid action",
  "游戏进行中不能退出，请让房主结束本局": "Ask the host to end the game before leaving your seat.",
  "游戏进行中，你目前是旁观者": "The game is in progress. You are watching.",
  "游戏还没开始": "The game has not started.",
  "你是旁观者": "You are a spectator.",
  "游戏进行中不能修改设置": "Cannot change settings mid-game.",
  "未知设置": "Unknown setting",
  "游戏进行中不能调整座位": "Seats are locked during play.",
  "游戏进行中不能移除玩家": "Cannot remove players during a game.",
  "游戏进行中不能修改": "Cannot change during a game.",
  "人数已满": "Table full",
  "游戏已在进行中": "Game already in progress",
  "无效": "Invalid",
  "该设备已经是玩家": "That device already has a seat.",
  "未知操作": "Unknown action",
  "松林": "Pine",
  "青石": "Slate",
  "长弓": "Bow",
  "溪流": "Brook",
  "影子": "Shade",
  "流星": "Comet",
  "雪羽": "Snow",
  "银铃": "Bell",
  "远山": "Hill",
  "云雀": "Lark",
  "白帆": "Sail",
  "飞鱼": "Fin",
  "请输入昵称": "Enter a name.",
  "房间已满": "Room full",
  "地址无效": "Invalid address",
  "房间过多，请稍后再试": "Too many rooms. Try again later.",
  "找不到房间，请核对房间号": "Check your room code.",
  "牌桌已更新，请重新操作": "Table updated. Try again.",
  "仅房主可操作": "Only the host can do that.",
  "你不是本局玩家": "You are not playing this game.",
  "现在不是组队阶段": "It is not time to select a team.",
  "只有队长可以选择队员": "Only the leader may select a team.",
  "队员无效": "Invalid team member",
  "现在不是投票阶段": "Voting is closed.",
  "现在不是执行任务阶段": "There is no active quest.",
  "你不在本次任务队伍中": "You are not on this quest.",
  "你已经提交过了": "Already submitted",
  "正义方只能选择「成功」": "Good must play Success.",
  "现在不能使用湖中仙女": "The Lady is unavailable now.",
  "你没有湖中仙女": "You do not hold the Lady token.",
  "请选择一名其他玩家": "Choose a different player.",
  "不能查验曾经持有过湖中仙女的玩家": "You cannot inspect a previous holder.",
  "现在不是刺杀阶段": "This is not the assassination phase.",
  "只有刺客可以刺杀": "Only the Assassin can strike.",
  "局域网": "Local",
  "牌桌繁忙，请稍后重试": "Table busy. Try again.",
  "请在开房手机上创建房间": "Create the room on the host phone.",
  "请让开房手机保持游戏页面在前台": "Keep the game open on the host iPhone."
};
if(typeof module!=='undefined')module.exports=english;
};
modules["./game"] = function(require,module){
'use strict';
const data=require('./public/data');
const {ROLES,validateSetup,effectiveSettings,buildRoleList,SETUP,failsNeeded}=data;
// The browser referee journals these draws, including the first leader.
const {randomInt:randInt}=require('node:crypto');
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function teamOf(role) {
  return ROLES[role].team;
}

// ids：按座位顺时针排列的玩家 id
function newGame(ids, settings, opts = {}) {
  const n = ids.length;
  const err = validateSetup(n, settings);
  if (err) throw new Error(err);
  settings = effectiveSettings(n, settings);
  const roleList = opts.roles || shuffle(buildRoleList(n, settings));
  const roles = {};
  ids.forEach((id, i) => { roles[id] = roleList[i]; });
  const leader = opts.leader ?? randInt(n);
  const g = {
    n,
    seats: ids.slice(),
    roles,
    settings: { ...settings },
    composition: buildRoleList(n, settings),
    phase: 'reveal',
    quest: 0,
    leader,
    attempt: 0, // 本轮已被否决的组队次数
    team: [],
    votes: {},
    questVotes: {},
    ready: {},
    quests: SETUP[n].quests.map((size, i) => ({ size, need: failsNeeded(n, i), result: null, fails: 0, team: null })),
    proposals: [],
    lady: null,
    assassination: null,
    winner: null,
    reason: null,
    log: [],
    eventSeq: 0,
  };
  if (settings.lady) {
    const holder = ids[(leader - 1 + n) % n]; // 首任队长右手边（逆时针方向）的玩家
    g.lady = { holder, used: [holder], checks: [] };
  }
  return g;
}

function ev(g, e) {
  g.eventSeq += 1;
  g.log.push({ id: g.eventSeq, ...e });
}

function finish(g, winner, reason) {
  g.phase = 'end';
  g.winner = winner;
  g.reason = reason;
  ev(g, { type: 'end' });
}

function beginQuests(g) {
  g.phase = 'team';
  g.team = [];
  g.votes = {};
}

function nextQuest(g) {
  g.quest += 1;
  g.attempt = 0;
  g.leader = (g.leader + 1) % g.n;
  g.team = [];
  g.votes = {};
  g.questVotes = {};
  g.phase = 'team';
}

function forceStart(g) {
  if (g.phase === 'reveal') beginQuests(g);
}

function resolveVote(g) {
  const yes = g.seats.filter((p) => g.votes[p]).length;
  const approved = yes * 2 > g.n;
  g.proposals.push({
    quest: g.quest,
    attempt: g.attempt,
    leader: g.seats[g.leader],
    team: g.team.slice(),
    votes: { ...g.votes },
    approved,
  });
  ev(g, { type: 'vote', p: g.proposals.length - 1 });
  if (approved) {
    g.phase = 'quest';
    g.questVotes = {};
    return;
  }
  g.attempt += 1;
  if (g.attempt >= 5) {
    finish(g, 'evil', 'reject5');
    return;
  }
  g.leader = (g.leader + 1) % g.n;
  g.team = [];
  g.votes = {};
  g.phase = 'team';
}

function resolveQuest(g) {
  const fails = g.team.filter((p) => g.questVotes[p] === false).length;
  const q = g.quests[g.quest];
  q.fails = fails;
  q.team = g.team.slice();
  q.result = fails >= q.need ? 'fail' : 'success';
  ev(g, { type: 'quest', q: g.quest });
  const ok = g.quests.filter((x) => x.result === 'success').length;
  const bad = g.quests.filter((x) => x.result === 'fail').length;
  g.questVotes = {};
  if (bad >= 3) return finish(g, 'evil', 'quests');
  if (ok >= 3) {
    g.phase = 'assassin';
    return;
  }
  if (g.lady && g.quest >= 1 && g.quest <= 3) {
    g.phase = 'lady';
    return;
  }
  nextQuest(g);
}

// 玩家操作；返回错误信息或 null
function act(g, id, a) {
  if (!g.seats.includes(id)) return '你不是本局玩家';
  if (!a || typeof a.type !== 'string') return '无效操作';
  const role = g.roles[id];
  switch (a.type) {
    case 'ready': {
      if (g.phase !== 'reveal') return null;
      g.ready[id] = true;
      if (g.seats.every((p) => g.ready[p])) beginQuests(g);
      return null;
    }
    case 'propose': {
      if (g.phase !== 'team') return '现在不是组队阶段';
      if (g.seats[g.leader] !== id) return '只有队长可以选择队员';
      const team = Array.isArray(a.team) ? [...new Set(a.team)] : [];
      const size = g.quests[g.quest].size;
      if (team.length !== size) return `本轮任务需要 ${size} 名队员`;
      if (!team.every((p) => g.seats.includes(p))) return '队员无效';
      g.team = g.seats.filter((p) => team.includes(p)); // 按座位排序
      g.votes = {};
      g.phase = 'vote';
      return null;
    }
    case 'vote': {
      if (g.phase !== 'vote') return '现在不是投票阶段';
      g.votes[id] = !!a.approve;
      if (g.seats.every((p) => p in g.votes)) resolveVote(g);
      return null;
    }
    case 'quest': {
      if (g.phase !== 'quest') return '现在不是执行任务阶段';
      if (!g.team.includes(id)) return '你不在本次任务队伍中';
      if (id in g.questVotes) return '你已经提交过了';
      const success = !!a.success;
      if (!success && teamOf(role) === 'good') return '正义方只能选择「成功」';
      g.questVotes[id] = success;
      if (g.team.every((p) => p in g.questVotes)) resolveQuest(g);
      return null;
    }
    case 'lady': {
      if (g.phase !== 'lady' || !g.lady) return '现在不能使用湖中仙女';
      if (g.lady.holder !== id) return '你没有湖中仙女';
      const t = a.target;
      if (!g.seats.includes(t) || t === id) return '请选择一名其他玩家';
      if (g.lady.used.includes(t)) return '不能查验曾经持有过湖中仙女的玩家';
      g.lady.checks.push({ quest: g.quest, holder: id, target: t, result: teamOf(g.roles[t]) });
      g.lady.used.push(t);
      g.lady.holder = t;
      ev(g, { type: 'lady', i: g.lady.checks.length - 1 });
      nextQuest(g);
      return null;
    }
    case 'assassinate': {
      if (g.phase !== 'assassin') return '现在不是刺杀阶段';
      if (role !== 'assassin') return '只有刺客可以刺杀';
      const t = a.target;
      if (!g.seats.includes(t) || t === id) return '请选择一名其他玩家';
      const hit = g.roles[t] === 'merlin';
      g.assassination = { assassin: id, target: t, hit };
      finish(g, hit ? 'evil' : 'good', hit ? 'merlinHit' : 'merlinMiss');
      return null;
    }
    default:
      return '未知操作';
  }
}

// 某个玩家在夜晚应当看到的信息（按座位顺序，不泄露具体角色）
function knowledge(g, id) {
  const r = g.roles[id];
  const evil = (p) => teamOf(g.roles[p]) === 'evil';
  if (r === 'merlin') {
    return g.seats.filter((p) => p !== id && evil(p) && g.roles[p] !== 'mordred');
  }
  if (r === 'percival') {
    return g.seats.filter((p) => g.roles[p] === 'merlin' || g.roles[p] === 'morgana');
  }
  if (evil(id) && r !== 'oberon') {
    return g.seats.filter((p) => p !== id && evil(p) && g.roles[p] !== 'oberon');
  }
  return [];
}

// 给某个玩家（或旁观者 id=null）看的视图：只包含他应知道的信息
function viewFor(g, id) {
  const me = g.seats.includes(id) ? id : null;
  const v = {
    n: g.n,
    seats: g.seats,
    phase: g.phase,
    quest: g.quest,
    leader: g.seats[g.leader],
    attempt: g.attempt,
    team: g.team,
    voted: g.phase === 'vote' ? g.seats.filter((p) => p in g.votes) : [],
    questDone: g.phase === 'quest' ? g.team.filter((p) => p in g.questVotes) : [],
    ready: g.phase === 'reveal' ? g.seats.filter((p) => g.ready[p]) : [],
    quests: g.quests,
    proposals: g.proposals,
    composition: g.composition,
    lady: g.lady
      ? { holder: g.lady.holder, used: g.lady.used, checks: g.lady.checks.map(({ quest, holder, target }) => ({ quest, holder, target })) }
      : null,
    assassination: g.assassination,
    winner: g.winner,
    reason: g.reason,
    roles: g.phase === 'end' ? g.roles : null,
    log: g.log,
    me: null,
  };
  if (me) {
    const role = g.roles[me];
    v.me = {
      id: me,
      role,
      sees: knowledge(g, me),
      vote: g.phase === 'vote' && me in g.votes ? g.votes[me] : null,
      questVote: g.phase === 'quest' && me in g.questVotes ? g.questVotes[me] : null,
      ladyChecks: g.lady ? g.lady.checks.filter((c) => c.holder === me) : [],
      hasOberon: teamOf(role) === 'evil' && role !== 'oberon' && g.composition.includes('oberon'),
    };
  }
  return v;
}

module.exports={...data, teamOf, newGame, forceStart, act, knowledge, viewFor};
};
modules["./recovery"] = function(require,module){
'use strict';
const {randomInt, randomUUID}=require('node:crypto');

// Avalon separates device ids from seat ids. Never use a nickname as proof
// of ownership, and never put a recovery code or a token in a player view.
function device(g,seat) {
  return g.room ? g.players.find(p=>p.id===seat?.dev) : seat;
}
function eligible(g,p) {
  return p && p.id!==g.host && p.token && !p.online && !p.bot && !p.ghost;
}
function issueCode(g,actor,target) {
  const seat=(g.room||g).players.find(s=>s.id===target);
  const p=device(g,seat);
  if(actor.id!==g.host || !eligible(g,p)) return {error:'仅房主可为离线玩家生成恢复码'};
  p.recovery={code:String(randomInt(10000000,100000000)),until:Date.now()+120000,tries:5,seat:target};
  g.rev++;
  return {recoveryCode:p.recovery.code};
}

// A successful exchange rotates the credential in place, preserving every
// reference to the player, including pending choices and hidden cards.
function recoverSeat(g,a) {
  if(typeof a.name!=='string')return null;
  const seat=(g.room||g).players.find(s=>s.name===a.name.trim());
  const p=device(g,seat);
  if(!eligible(g,p)) {
    if(a.recoveryCode)return {error:'恢复码无效或已过期，请让房主重新生成'};
    if(p?.token && !p.bot)return {error:'该昵称仍在线。若刚换设备，请等原座位离线后再试'};
    return null;
  }
  const key=p.recovery;
  const invalid={needsCode:true,error:'恢复码无效或已过期，请让房主重新生成'};
  if(!a.recoveryCode)return {needsCode:true,error:'该座位已离线，请向房主索取恢复码'};
  if(!key || key.seat!==seat.id || key.until<=Date.now() || !key.tries)return invalid;
  if(key.code!==a.recoveryCode){
    key.tries--;
    g.rev++;
    return invalid;
  }
  delete p.recovery;
  p.token=randomUUID();
  p.online=true;
  p.seen=Date.now();
  if(g.room)g.room.members[p.id].lastSeen=p.seen;
  g.rev++;
  return {player:p};
}

// Browser-hosted referees can be suspended together with their network.
// Give previously connected guests a chance to resubscribe before ticking.
function resumeTable(g,now=Date.now()) {
  if(!g)return;
  for(const p of g.players)if(p.online && p.token){
    p.seen=now;
    if(g.room)g.room.members[p.id].lastSeen=now;
  }
}
module.exports={issueCode,recoverSeat,resumeTable};
};
modules["./rooms"] = function(require,module){
'use strict';
const {randomInt,randomUUID}=require('node:crypto');
const {issueCode,recoverSeat}=require('./recovery');
const QRCode=require('./vendor/QRCode');
// 房间（大厅 + 对局）状态机：只在房主设备上运行。纯逻辑，可在 Node 中测试。
const G=require('./game');

const ONLINE_MS = 45000;

function cleanName(name) {
  return String(name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12) || '玩家';
}

function createRoom({ code, roomId, hostDev, hostName, hostPlays = true }) {
  const r = {
    v: 1,
    code,
    roomId,
    hostDev,
    createdAt: Date.now(),
    players: [], // [{id, dev, name}] —— 按座位顺时针排列
    members: {}, // dev -> {name, pub, lastSeen, ack, err}
    settings: G.defaultSettings(),
    game: null,
    gameNo: 0,
    nextId: 1,
  };
  r.members[hostDev] = { name: cleanName(hostName), pub: null, lastSeen: 0, ack: 0, err: null };
  if (hostPlays) addPlayer(r, hostDev, hostName);
  return r;
}

function uniqueName(r, name, exceptId) {
  const base = cleanName(name);
  let n = base;
  let k = 2;
  while (r.players.some((p) => p.id !== exceptId && p.name === n)) n = `${base}${k++}`;
  return n;
}

function addPlayer(r, dev, name) {
  const p = { id: `p${r.nextId++}`, dev, name: uniqueName(r, name) };
  r.players.push(p);
  return p;
}

function playerByDev(r, dev) {
  return r.players.find((p) => p.dev === dev) || null;
}

function isOnline(r, dev, now = Date.now()) {
  if (dev === r.hostDev) return true;
  const m = r.members[dev];
  return !!m && now - m.lastSeen < ONLINE_MS;
}

function join(r, dev, name) {
  const m = r.members[dev];
  if (m) m.name = cleanName(name);
  const p = playerByDev(r, dev);
  if (p) {
    if (!r.game) p.name = uniqueName(r, name, p.id);
    return;
  }
  if (!r.game && r.players.length < G.MAX_PLAYERS) addPlayer(r, dev, name);
  // 否则作为旁观者
}

// 来自玩家设备的消息（已解密、已验证身份）。返回是否有变化。
function deviceMessage(r, dev, msg, pub, now = Date.now()) {
  let m = r.members[dev];
  if (!m) {
    m = r.members[dev] = { name: cleanName(msg.name), pub, lastSeen: now, ack: 0, err: null };
  }
  const wasOnline = now - m.lastSeen < ONLINE_MS;
  m.lastSeen = now;
  if (msg.kind === 'join') {
    join(r, dev, msg.name);
    return true;
  }
  if (msg.kind === 'act') {
    if (typeof msg.seq !== 'number' || msg.seq <= m.ack) return true; // 重复消息，只需回执
    m.ack = msg.seq;
    const err = playerAction(r, dev, msg.a);
    m.err = err ? { seq: msg.seq, msg: err } : null;
    return true;
  }
  // ping
  return !wasOnline;
}

// 玩家操作（房主自己的操作也走这里）
function playerAction(r, dev, a) {
  if (!a || typeof a.type !== 'string') return '无效操作';
  const p = playerByDev(r, dev);
  if (a.type === 'leave') {
    if (r.game && r.game.phase!=='end' && p) return '游戏进行中不能退出，请让房主结束本局';
    if (p) r.players = r.players.filter((x) => x !== p);
    return null;
  }
  if (a.type === 'join') {
    join(r, dev, a.name || (r.members[dev] && r.members[dev].name));
    return r.game && !p ? '游戏进行中，你目前是旁观者' : null;
  }
  if (!r.game) return '游戏还没开始';
  if (!p) return '你是旁观者';
  return G.act(r.game, p.id, a);
}

// 房主专用操作
function hostCommand(r, c) {
  switch (c.type) {
    case 'setting': {
      if (r.game) return '游戏进行中不能修改设置';
      if (!(Object.hasOwn(G.defaultSettings(), c.key))) return '未知设置';
      if (c.key === 'preset' && !c.value) {
        // 切换到自定义时，从当前人数的标准配置开始改
        Object.assign(r.settings, G.effectiveSettings(r.players.length, { ...r.settings, preset: true }));
      }
      r.settings[c.key] = !!c.value;
      return null;
    }
    case 'move': {
      const i = r.players.findIndex((p) => p.id === c.id);
      const j = i + c.dir;
      if (![1,-1].includes(c.dir) || i < 0 || j < 0 || j >= r.players.length) return null;
      if (r.game) return '游戏进行中不能调整座位';
      [r.players[i], r.players[j]] = [r.players[j], r.players[i]];
      return null;
    }
    case 'kick': {
      if (r.game) return '游戏进行中不能移除玩家';
      r.players = r.players.filter((p) => p.id !== c.id);
      return null;
    }
    case 'hostPlay': {
      if (r.game) return '游戏进行中不能修改';
      const p = playerByDev(r, r.hostDev);
      if (c.value && !p) {
        if (r.players.length >= G.MAX_PLAYERS) return '人数已满';
        addPlayer(r, r.hostDev, r.members[r.hostDev].name);
      }
      if (!c.value && p) r.players = r.players.filter((x) => x !== p);
      return null;
    }
    case 'start': {
      if (r.game && r.game.phase !== 'end') return '游戏已在进行中';
      const err = G.validateSetup(r.players.length, r.settings);
      if (err) return err;
      r.game = G.newGame(r.players.map((p) => p.id), r.settings);
      r.gameNo += 1;
      return null;
    }
    case 'skipReveal': {
      if (r.game) G.forceStart(r.game);
      return null;
    }
    case 'toLobby': {
      r.game = null;
      return null;
    }
    case 'rebind': {
      // 把某个玩家的座位交给另一台设备（换手机 / 手机没电时用）
      const p = r.players.find((x) => x.id === c.id);
      if (!p || !r.members[c.dev]) return '无效';
      const old = playerByDev(r, c.dev);
      if (old) return '该设备已经是玩家';
      p.dev = c.dev;
      return null;
    }
    default:
      return '未知操作';
  }
}

// 给某台设备的完整视图
function viewFor(r, dev, now = Date.now()) {
  const p = playerByDev(r, dev);
  const m = r.members[dev];
  const isHost = dev === r.hostDev;
  const v = {
    roomId: r.roomId,
    code: r.code,
    gameNo: r.gameNo,
    isHost,
    you: { pid: p ? p.id : null, name: p ? p.name : m ? m.name : '' },
    players: r.players.map((x) => ({
      id: x.id,
      name: x.name,
      online: isOnline(r, x.dev, now),
      host: x.dev === r.hostDev,
    })),
    hostName: r.members[r.hostDev] ? r.members[r.hostDev].name : '',
    settings: r.settings,
    game: r.game ? G.viewFor(r.game, p ? p.id : null) : null,
    ack: m ? m.ack : 0,
    err: m ? m.err : null,
  };
  if (isHost) {
    v.devices = Object.entries(r.members)
      .filter(([d]) => d !== r.hostDev && !playerByDev(r, d))
      .filter(([d]) => isOnline(r, d, now))
      .map(([d, x]) => ({ dev: d, name: x.name }));
  }
  return v;
}

function qr(url) {
  const q=new QRCode(-1,0);
  q.addData(url);q.make();
  const size=q.getModuleCount()+8;
  let d='';
  q.modules.forEach((row,y)=>row.forEach((on,x)=>{if(on)d+='M'+(x+4)+' '+(y+4)+'h1v1h-1z'}));
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+size+' '+size+'" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path fill="#0a1221" d="'+d+'"/></svg>';
}

// Browser referee, desktop and iPhone share the same per-device view.
// Tokens authorize commands. Device ids are distinct and safe for seat transfers.
const rooms=new Map();
const check=(ok,msg='无效操作')=>{if(!ok)throw Error(msg)};
const botNames='松林 青石 长弓 溪流 影子 流星 雪羽 银铃 远山 云雀 白帆 飞鱼'.split(' ');
function link(g,name,bot=false){
  check(typeof name==='string'&&name.trim()&&name.length<=12,'请输入昵称');
  check(g.players.length<40,'房间已满');
  const p={id:randomUUID(),token:bot?null:randomUUID(),bot,online:true,seen:Date.now()};
  g.players.push(p);
  if(!g.host){
    g.host=p.id;
    g.room=createRoom({code:g.code,roomId:randomUUID(),hostDev:g.host,hostName:name});
  }else deviceMessage(g.room,p.id,{kind:'join',name},null);
  return p;
}
function state(g,p){
  const r=g.room, s=viewFor(r,p.id);
  // A bot never needs an online badge or a device-replacement prompt.
  s.players.forEach((q,i)=>{
    q.bot=!!g.players.find(d=>d.id===r.players[i].dev)?.bot;
    if(q.bot)q.online=true;
  });
  return {...s,phase:r.game?.phase||'lobby',rev:g.rev,serial:g.serial,me:s.you.pid};
}
function actionKey(r){
  const b=r.game;
  return b?[r.gameNo,b.phase,b.quest,b.attempt].join('/'):'lobby';
}
function step(g){
  g.rev++;
  const key=actionKey(g.room);
  if(key!==g.key){g.key=key;g.serial++}
  g.nextBot=Date.now()+600;
}
function unlink(g,p){
  delete g.room.members[p.id];
  g.players=g.players.filter(q=>q!==p);
}
function dispatch(a,port,ips){
  check(a&&typeof a==='object');
  if(a.type==='network')return {ips:ips(),port};
  if(a.type==='qr'){
    check(typeof a.url==='string'&&/^http:\/\/[\d.]+:\d{1,5}\/\?room=\d{4}$/.test(a.url)&&a.url.length<=60,'地址无效');
    return {svg:qr(a.url)};
  }
  let g=rooms.get(a.code),p;
  if(a.type==='create'){
    check(rooms.size<300,'房间过多，请稍后再试');
    let code;
    do {code=String(randomInt(1000,10000))}while(rooms.has(code));
    g={code,rev:0,serial:0,players:[]};
    p=link(g,a.name);
    rooms.set(code,g);
  }else{
    if(!g)return {expired:true,error:'找不到房间，请核对房间号'};
    const r=g.room;
    if(a.type==='join') {
      const recovered=recoverSeat(g,a);
      if(recovered?.player) {
        p=recovered.player;
        return {state:state(g,p),token:p.token};
      }
      if(recovered)return recovered;
      p=link(g,a.name);
    }
    else{
      p=g.players.find(q=>q.token&&q.token===a.token);
      if(!p)return {expired:true,error:'座位已失效，请重新加入'};
      p.seen=r.members[p.id].lastSeen=Date.now();
      if(!p.online){p.online=true;g.rev++}
      delete p.recovery;
      if(a.type==='recover')return issueCode(g,p,a.target);
      if(a.type==='poll')return g.rev===a.rev?{}:{state:state(g,p)};
      if(a.type==='leave'){
        if(p.id===g.host)rooms.delete(g.code);
        else{
          const msg=playerAction(r,p.id,{type:'leave'});
          check(!msg,msg);
          unlink(g,p);
          step(g);
        }
        return {left:true};
      }
      if(a.type==='answer'){
        check(a.serial===g.serial,'牌桌已更新，请重新操作');
        check(['join','ready','propose','vote','quest','lady','assassinate'].includes(a.move?.type));
        const msg=playerAction(r,p.id,a.move);
        check(!msg,msg);
      }else{
        check(p.id===g.host,'仅房主可操作');
        if(a.type==='bot'){
          check(!r.game&&r.players.length<G.MAX_PLAYERS,'房间已满');
          const names=botNames.filter(n=>!r.players.some(q=>q.name===n));
          link(g,names[randomInt(names.length)],true);
        }else{
          const command=a.type==='reset'?{type:'toLobby'}:a.command;
          check((a.type==='reset'||a.type==='manage')&&command&&['setting','move','kick','hostPlay','start','skipReveal','toLobby','rebind'].includes(command.type));
          const old=r.players.find(q=>q.id===command.id)?.dev;
          if(command.type==='rebind')check(g.players.some(q=>!q.bot&&q.id===command.dev&&q.online));
          const msg=hostCommand(r,command);
          check(!msg,msg);
          if(['kick','rebind'].includes(command.type)&&old){
            const device=g.players.find(q=>q.id===old);
            if(device?.bot)unlink(g,device);
          }
        }
      }
    }
  }
  step(g);
  return {state:state(g,p),token:p.token};
}
// Practice bots use only the information visible to their seat.
function botAction(v){
  const b=v.game, p=b.me;
  if(!p)return;
  const pick=list=>list[randomInt(list.length)];
  const others=b.seats.filter(id=>id!==p.id);
  if(b.phase==='reveal'&&!b.ready.includes(p.id))return {type:'ready'};
  if(b.phase==='team'&&b.leader===p.id){
    const pool=others.slice(),team=[p.id];
    while(team.length<b.quests[b.quest].size)team.push(pool.splice(randomInt(pool.length),1)[0]);
    return {type:'propose',team};
  }
  if(b.phase==='vote'&&!b.voted.includes(p.id))return {type:'vote',approve:b.team.includes(p.id)||b.attempt>=3||randomInt(3)>0};
  if(b.phase==='quest'&&b.team.includes(p.id)&&!b.questDone.includes(p.id))return {type:'quest',success:G.teamOf(p.role)==='good'||randomInt(5)===0};
  if(b.phase==='lady'&&b.lady.holder===p.id)return {type:'lady',target:pick(others.filter(id=>!b.lady.used.includes(id)))};
  if(b.phase==='assassin'&&p.role==='assassin')return {type:'assassinate',target:pick(others.filter(id=>!p.sees.includes(id)))};
}
function tick(now=Date.now()){
  for(const g of rooms.values()){
    if(g.players.every(p=>p.bot||now-p.seen>7200000)){rooms.delete(g.code);continue}
    const r=g.room;
    for(const p of g.players){
      if(!p.bot&&p.online&&now-p.seen>=ONLINE_MS){p.online=false;g.rev++}
      if(p.bot)r.members[p.id].lastSeen=now;
    }
    if(!r.game||r.game.phase==='end'||now<g.nextBot)continue;
    for(const p of g.players.filter(q=>q.bot)){
      const a=botAction(viewFor(r,p.id,now));
      if(!a)continue;
      playerAction(r,p.id,a);
      step(g);
      break;
    }
  }
}

module.exports={ONLINE_MS, cleanName, createRoom, playerByDev, isOnline, deviceMessage, playerAction, hostCommand, viewFor,rooms,dispatch,tick,qr};
};
  const {rooms,dispatch,tick,qr}=load('./rooms');
  const {resumeTable}=load('./recovery');
  const table=()=>rooms.values().next().value;
  const journal=[];
  function apply(entry,replay=false) {
    const g=table(),rev=g?.rev;
    event=entry;
    index=0;
    let result;
    try {
      if(entry.command) {
        result=dispatch(entry.command);
        if(entry.command.type==='create') table().fixedHost=true;
      } else if(g) {
        if(replay) g.players.forEach((p,i)=>{if(entry.seen[i]!=null)p.seen=entry.seen[i]});
        else entry.seen=g.players.map(p=>p.seen);
        tick(entry.at);
      }
    } catch(e) {
      if(replay&&!entry.failed) throw e;
      entry.failed=true;
      result={error:e.message};
    } finally {
      event=null;
    }
    if(rev!==table()?.rev) journal.push(entry);
    return result;
  }
  for(const entry of saved||[]) apply(entry,true);
  if(saved?.length&&table()) {
    resumeTable(table());
  }
  return {journal, qr, table, resumeGuests:()=>resumeTable(table()), run(command) {
    return apply({at:Date.now(),r:[],command});
  }};
};
