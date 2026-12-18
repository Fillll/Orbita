// Sources: Li, Li & Liao (2021), https://arxiv.org/abs/2007.10184
// Xiaoming Li & Shijun Liao (2020), https://www.researchsquare.com/article/rs-55711/v1
// CC BY 4.0, https://creativecommons.org/licenses/by/4.0/. Selected and repacked
// numerical records with measured encounter distances and signed return rotations.
// Liao, Li & Yang (2022), https://doi.org/10.1016/j.newast.2022.101850
// Tables, precision, filtering and generation are documented in tools/import-orbita-catalog.py.
(() => {
  'use strict';
  const blockSize = 4096;
  const rowBytes = 60;
  const base = globalThis.document?.currentScript?.src || globalThis.location?.href;
  // BEGIN GENERATED INDEX
  const groups = {"li": [0, 13003], "bhh1": [13003, 28814], "bhh2": [41817, 16608], "broucke": [58425, 61402], "henon": [119827, 88756], "sat3": [208583, 1108], "sat5": [209691, 6989], "sat7": [216680, 10372], "sat8": [227052, 1410], "sat9": [228462, 7312], "sat11": [235774, 5458], "sat13": [241232, 4731], "sat15": [245963, 3478], "sat17": [249441, 1932], "sat58": [251373, 44], "sat47": [251417, 140], "sat43": [251557, 102], "sat45": [251659, 115], "sat14": [251774, 268], "sat12": [252042, 481], "sat19": [252523, 909], "sat6": [253432, 420], "sat4": [253852, 42], "sat10": [253894, 2249], "sat16": [256143, 82], "sat41": [256225, 71], "sat39": [256296, 40], "sat18": [256336, 60], "sat44": [256396, 54], "sat42": [256450, 61], "sat40": [256511, 64], "sat48": [256575, 39], "sat46": [256614, 50]};
  const files = [
  [
    "00-c1ee84cadfd353b7.bin.gz",
    4096
  ],
  [
    "01-6f3687e3ed1809fc.bin.gz",
    4096
  ],
  [
    "02-7455bda7f8376753.bin.gz",
    4096
  ],
  [
    "03-57e81ae22f9cc440.bin.gz",
    4096
  ],
  [
    "04-731414d278db9e4c.bin.gz",
    4096
  ],
  [
    "05-958a6eb36669f755.bin.gz",
    4096
  ],
  [
    "06-e5f9edcde4f8960d.bin.gz",
    4096
  ],
  [
    "07-74e76f780316b4b1.bin.gz",
    4096
  ],
  [
    "08-251c022a8ad6f305.bin.gz",
    4096
  ],
  [
    "09-eb6fb0c391a401be.bin.gz",
    4096
  ],
  [
    "10-544fab8b2230c952.bin.gz",
    4096
  ],
  [
    "11-b8d3dee0245fe600.bin.gz",
    4096
  ],
  [
    "12-58ba8437cf285485.bin.gz",
    4096
  ],
  [
    "13-e553b4c3bb4494cc.bin.gz",
    4096
  ],
  [
    "14-4c024c24fc67e13b.bin.gz",
    4096
  ],
  [
    "15-20ecdd8b57e14502.bin.gz",
    4096
  ],
  [
    "16-fe6d1120b13fa2e7.bin.gz",
    4096
  ],
  [
    "17-bc009f753869bbfa.bin.gz",
    4096
  ],
  [
    "18-79ce0351d0417437.bin.gz",
    4096
  ],
  [
    "19-cd725bdc3ce09820.bin.gz",
    4096
  ],
  [
    "20-348bf7e35662e662.bin.gz",
    4096
  ],
  [
    "21-b6ce2e3fa3cf73f9.bin.gz",
    4096
  ],
  [
    "22-bc3347c4e35ceb4c.bin.gz",
    4096
  ],
  [
    "23-20be15e199f8b87d.bin.gz",
    4096
  ],
  [
    "24-793dc5ef6dbbaa8a.bin.gz",
    4096
  ],
  [
    "25-46295b0835d3493a.bin.gz",
    4096
  ],
  [
    "26-b994b3b0817a9f87.bin.gz",
    4096
  ],
  [
    "27-acdf5012248edf95.bin.gz",
    4096
  ],
  [
    "28-ca0630eafedcd9f8.bin.gz",
    4096
  ],
  [
    "29-4bd09b87d769ac2a.bin.gz",
    4096
  ],
  [
    "30-654d2808b1c58efd.bin.gz",
    4096
  ],
  [
    "31-681aebb9199420c3.bin.gz",
    4096
  ],
  [
    "32-3178977a2bb4520f.bin.gz",
    4096
  ],
  [
    "33-7296145555ebdb91.bin.gz",
    4096
  ],
  [
    "34-59efeab2a3973e98.bin.gz",
    4096
  ],
  [
    "35-4b7ded9ef3a8e05f.bin.gz",
    4096
  ],
  [
    "36-00bc4892f308380a.bin.gz",
    4096
  ],
  [
    "37-e2f955322b53f2a5.bin.gz",
    4096
  ],
  [
    "38-a25c8e1c6a5d15c4.bin.gz",
    4096
  ],
  [
    "39-087f416740f40b66.bin.gz",
    4096
  ],
  [
    "40-c1aa6a25e07ff88d.bin.gz",
    4096
  ],
  [
    "41-0bd97e5320484c88.bin.gz",
    4096
  ],
  [
    "42-acb4658b67452764.bin.gz",
    4096
  ],
  [
    "43-9b047ddfc779fbed.bin.gz",
    4096
  ],
  [
    "44-6e140c6a6026354f.bin.gz",
    4096
  ],
  [
    "45-68e7737b96b2b217.bin.gz",
    4096
  ],
  [
    "46-f18df3150086c614.bin.gz",
    4096
  ],
  [
    "47-2f811ddae66fc338.bin.gz",
    4096
  ],
  [
    "48-adc6916bc3d16990.bin.gz",
    4096
  ],
  [
    "49-db99fff254c76ad5.bin.gz",
    4096
  ],
  [
    "50-979def1abd15632a.bin.gz",
    4096
  ],
  [
    "51-3580f2c7c3140658.bin.gz",
    4096
  ],
  [
    "52-a586eafea814a514.bin.gz",
    4096
  ],
  [
    "53-3a35bfecac0bd82c.bin.gz",
    4096
  ],
  [
    "54-26305219c09cf4d8.bin.gz",
    4096
  ],
  [
    "55-6634641dd732a19c.bin.gz",
    4096
  ],
  [
    "56-ed7683a59b85a44e.bin.gz",
    4096
  ],
  [
    "57-34d0841bab5c8e23.bin.gz",
    4096
  ],
  [
    "58-475178491f5da7fa.bin.gz",
    4096
  ],
  [
    "59-26954d178587ed78.bin.gz",
    4096
  ],
  [
    "60-c1ee425f30387dba.bin.gz",
    4096
  ],
  [
    "61-e70920bef6f4486b.bin.gz",
    4096
  ],
  [
    "62-769d7a4d6dcb22f9.bin.gz",
    2712
  ]
];
  const examples = {
  "li": {
    "0": "IAP0AhcUTMR7SMG/wgHf4dYeBECinAcb1j/UP2dYGebtoxRAAAAAAAAAAAC+GT8/XgqiPTSVKzzJCTw/",
    "2167": "jgOIA+Hmbg4DEtC/wtBTRONL+j9Tsal8tWHaP9A8TqpENBpAAAAAAAAAAAAcjEI/9kh+PbQptzywIls/",
    "4334": "uQO6A4u2HTv8odO/xfRQ37Om9j+okWkxeK/bP6N1/7qzDBxAAAAAAAAAAAB+u0U/4uJmPRToDD0U1GM/",
    "6501": "3QP4AyEhiAaaNNe/7rce10348z9e+7xnLjjcP4W6uknlvx1AAAAAAAAAAAAxtUs/Ki80PWIqVT1uk28/",
    "8668": "8gNVBIWwcmSY6di/VZcVn8AD8z95zZvtqSzbP78/F8BATx5AAAAAAAAAAAC9Dl4/gwPOPE71kj11NHk/",
    "10835": "BwRMBHVf01YF1dq/SxpDZD7c8T+AmTEJezncP9xZjFxaXx9AAAAAAAAAAAB9fGA/9rLlPNzumz1fhHc/",
    "13002": "LwSwBGL1N1nOVNy/Qq4+8OMW8T8PQIur8GrbPzeI9kis1x9AAAAAAAAAAABZ/HM/2vSCPLMDyD2uXX8/"
  },
  "bhh1": {
    "0": "ZADmALFJwACB8/W/jpin43hc7L9MXcdXsn7qv7XyhDDS+CVAi5VlPrWF2D94fro/fhRIPwicrz/N/nk/",
    "4802": "8ACcCdLEPMj3iOy/Fx8BHBol+L9gieZOlTncvxtpvbsy1hpAi5VlPrWF2D/S1r8/L8+lP75HZD8AAIA/",
    "9604": "fAFSDQ6O/O69/+q/arW9OznE+r+MkHSZ+ebVv/oXdkpeARhAi5VlPrWF2D82jb4/zEGvP+/9Vz8AAIA/",
    "14406": "CAIUDyfBl1m92uq/9YT8mA2X+78avxR5KQHSv4fPboHZEBdAi5VlPrWF2D8x37w/Lv6zP+vVVj8AAIA/",
    "19208": "ngJiDDMdkSZ9Je2/yMp6sLSt+L9oc6MW/onQv4w5VQwhLRlAi5VlPrWF2D8TSLg/dnu0P+kraT8AAIA/",
    "24010": "XAPaAg0HkL1bMfa/peiFccqu6r/aAmiV8rHXv7El5grGkSNAi5VlPrWF2D848po/Dg2fP96KsT9dTnw/",
    "28813": "pgRoBiS/WWO2O/O/ncx2XL+68L824lOE3VLGvxUvdY14OSBAi5VlPrWF2D9V3qA/aCS3P7PdmT8AAIA/"
  },
  "bhh2": {
    "0": "YAnAj1FQwc8ZRvO/pGeKCzrgA8B5y6sLP4mrP5NDd9NRX/g/dcK8+PuDhT9mFANAQwz+PtcZhj5kBnA+",
    "2767": "WBsgNaZ5FL/O2ve/PgbBp5iD+L/wpa2EfOvgP8cCY0mCggdAdcK8+PuDhT+zldE/2tl2P1jOGj8zJbk+",
    "5535": "5CXYJ7GoFAKK3/q/v2vNouad87+wN69wDgPqP9hp9fgujgxAdcK8+PuDhT8i7MQ/VVicP21jUT/ehc4+",
    "8303": "4C50JxAPWOw9ZPy/c7zIlGmO8r8OndzcoOnvP5xcBtvnoA1AdcK8+PuDhT/xdd8/PhqtPxQ3bD+6rNk+",
    "11071": "xDsAGVAs4oh06gDAov/u0mwP6b91wXVi4qT0P/MydTGKKRNAdcK8+PuDhT8agRZAByDhP6ZEqT/qu+g+",
    "13839": "WE2oFuaTBIUF1wLAXaUpugQT5b9VyvpvfQj5P8S0Gy8p5BRAdcK8+PuDhT+eLjBATUoEQHjQzj+COfo+",
    "16607": "CGs8D8v9K6CbiAfAttRKJK/O2r8Zeu+VXIj+P43UZKhMixpAdcK8+PuDhT/FcGRAR8wyQAe0GEDr8Q4/"
  },
  "broucke": {
    "0": "3gPUA75t1SXI1rK/AEqBbjjuDcB2WEjwedTVP7nlJ9JrsfE/is2qlHMdGUDszjE/pT2WPUG2lj0KZn8/",
    "10233": "ZgM+AytducJlZOK/FdD5DrG89L/SpE1B5V3Jv09yrLrszAFA47xkBUAHD0DztmA/YSoCPy4jEz/z0no/",
    "20467": "5ALuAtgU+8uXwQ/ASmM3HusE4b+uQxVXSxLhvwle9BaO4xBAq6lek/o55z9T1EVAZPt0QL4MfkC/gX8/",
    "30700": "WALQAiKE2CRprv+//ZDBEJva578A3l79jF7gv3cF9H4Ggg1Af9GGGIma+D8ru+M/GEjpP0lz/T8FL34/",
    "40934": "zAF4AOeUsxpR0QDAEXWGzp9f47/gYd9F31Tmv0zDSpNvbRFAVR2DizLg+j+zt8g/8/mtP4mKBkB7j3Q/",
    "51167": "IgGiAw6RPRQS2t6/yLhIHrXn+b+aX7P9Cizgv1HEXdkSUABAhlB5kreQDUBiaVg/xsnpPpDQ9j4K1H4/",
    "61401": "ZABuABHa+HiHThDAG5W1/jit37/rn9JSpvHsv5cMmKKrOxVA39UtQuDw5T9fLHVAmcxRQDx0gkBkIX8/"
  },
  "henon": {
    "0": "3gPUA3Jx+YbVc0LAtVI10HUMyL/h3WwJTLzjv4n3ptYlxBFAp+LBc8gioT9Wd8dBVJQTQqyeE0Lx/38/",
    "14792": "mAO+ALyXfNure6q/CHPSb+GkEcBCnIppRl7gP7U7JqHDJ/U/EjNvubgOsz+wuG4/3rSbPV/dUz2leFo/",
    "29585": "NAO8AqJ6Z7FatijAER/n1C0x07/dYyIDDevjv5p5K5BSxxJAhhXQFrDrxD8C0AlBiOBCQdayRUH08X8/",
    "44377": "vAIEAfdXGv/GkwHASTBT9yzX4r/CgHA9Wkniv2Dpa6mm4xBADKmcQvel+T89dtM/WcXRPzieDECSfHc/",
    "59170": "HAJAAR2fC04Uw/a/2j8Xb5Li6L982iOz/ATivxLG3b2idQxArVKXlyh/AkBb2J4/go90P6IYtj8haHM/",
    "73962": "SgHAA47kCC89Q9+/OuF0pt+V+b+8HVIerJbev4etYSR/ZwBAS3GVP3Z7DUBsWFc/yrLyPukZ+j7qS38/",
    "88755": "ZABuALUcFXfbRwfAGu4bUii04r/aBYu5Kq7sv/8lgPCu1hNAbLLphLfJ8D8RtzBATGgHQNw+OkCbF34/"
  },
  "sat3": {
    "0": "3gPUA1UAmEvJgPi/LbDMflex6b/UQuiGx4zVv3Kv9OKHGSNA/ApdnjyB2D8y66w/3zyYP1uUoz8AAIA/",
    "184": "mAN6A14As69KEfe/J4ERJrOT6r9/Mxe0KlTWv4KcPif9GSNA96PFJHoi2T+SqaQ/rZSbP7LXpz8AAIA/",
    "369": "NAPKA1QAtFqOXfa/6liqEe/n679ZC3AFKubXv0O1xp16oiJAK+UIdOvX2j+r1qo/zn2XP2KInz8AAIA/",
    "553": "xgKEA0wAtPSrKfW/8dZJAnUP7b/YLaJ1ERvavy8cAr35pSJAXYdwRhkF3D+AYqc/D3WXP+CRoD90wH8/",
    "738": "RAJmA1UAy/KAP/S/8ESb2E9Z7r/WfP7GrS7dv8fRZJzgjiJAk+mFRN283T8YF6k/CLWTP2JynT+g/X4/",
    "922": "rgHUAz8A7eIu6vO/yAuSxvrW779+aYoyMlDgv9YrDi758yFANmrNd5BW4D8j8bY/bQGJP61mjz8AAIA/",
    "1107": "ZACMAEgAo4EmAvO/LcLTYc1877/0Ht+Ji5/qvx1lDQnX0yVA2D9ExvAl0T/Z4s0/A5ghPzQRmD9kmm0/"
  },
  "sat5": {
    "0": "3gPUA0sACkiJLAXAWAiPf2wk5L+INt9oFNnZvxU2cRNYLjJAei+PNQkMwj+yCwZAnKMJQEx5DUAAAIA/",
    "1164": "XAPuAlUAlkHcSQvAxQ5dv1Jc3r+v2ytafkHhv4sZQYOlUDRA2KCQ6rqCxD8YxCRA2lfIP1oR8j8AAIA/",
    "2329": "2gKeAlQAs7JrPA7AiyDxbc9f27++AOF/W7jjvw0XIyZxCjZAfEuvdxpKxj81LjpAK16tPwGL5D8AAIA/",
    "3494": "WAJOAkoAOcpKJQ7APtsvsCpk27+TE/WreTblvzZjWv7nsTZAqPFm/dWVxj+uVUBAz26mP6o+5D827n8/",
    "4658": "1gESAmAAf4n1OgzAvrYjN0dO3b8c/yBOHizmv+Hc2clxbDZAzThHOvZxxj/Auj1AWyGoP0Xe5z8AAIA/",
    "5823": "VAHCAUwAAixPGwnA2ctwVJuE4L/rz/IhcTHnv2pcIxPKCDZAvHe5g1q4xD+4yjJAhRu3P2ui9z8Ekn4/",
    "6988": "ZABuAFoAz9wi6QPAMQBKJ10r5L9H8gEuvI3sv5nyo3xVxTdAc43floqvsT+J8BdAtM3WP5MYHkBoPn0/"
  },
  "sat7": {
    "0": "3gPUA1QALqTDvBDAXzg9MW0A3r8IcrCxI7Lev/3dKlMIGztAROjBu5dBtz9SpkdAEK4ZQG3WIUAAAIA/",
    "1728": "mAPaAkwAebLNnwzA6rvX0Py34L/RlJ76sCzfv5afOWdw9DxAEoMifeH/sz/SHydAfLtDQHu0TkBAIn8/",
    "3457": "NAOKAlwA2q55bQvAi5j7K+s34b8yK+N/+3zgv7ZYJOpvjD1AorukxOPcsz9BayNAI4lIQAUrVkC92n4/",
    "5185": "0AJcA1cAm2hyqRXAPm72n9EQ1r/JSoM4Dfrjv6cya0cG1T5AH0/L2M1nwj+2mYdAIp26P2/G6j8rzH8/",
    "6914": "bALGAlAA4m+oHxXAhKVkTvhJ1r8Qgi9OdTHlv464X2695D9Az3V9Cx8wwT/1xYVA9uvAP/l2+D9m0X8/",
    "8642": "uAHMAVYApSv1fhPAK2wlwy3K17+5+uB+nI3nv7XtQuZX3kBAf/tiHd0Kuz8qMX9AP3HYP7k1D0C7JX8/",
    "10371": "5gBkAFUAUAsuOgvAODD5rztm4L+azB1mXRLrv2BGj0o450FAYhziryxOoD+t5DlAaDomQHDRWUAc8Hw/"
  },
  "sat8": {
    "0": "3gPUA1AAGB/1EBbA4M+4/Y6Z079D5M6nBqbgv42kUq4fIDtATF2vaehKwT/cPoBAJcS7P16glT8TwE0/",
    "234": "1APCAVcAMIDE4QvAT/lut0jE3r+9b12yb1PgvwStPqnC3EFAq4n7i7ej9D+49hBAvDlHQCQOX0DTin0/",
    "469": "wAN8AV8AYPbaHwzAH748JPTX3b+zz8/WHADhv7g2aJD0RUJAJYIS6dRJ9T+l6RFAv81EQNj+YEC0CH0/",
    "704": "ogPaAlcAHUvJfg/Au0/aG6Mb4L8dBB7QuJHfvwvG32CU10BAdoVJkY4/sD8ZbzVApEtiQB52a0DxT38/",
    "939": "jgO4AU8A4QjDMAzA5uLmQUbt3r9GEf6pDQfhv2i7ti0Z+0FAWpyl36fR8T91MBZAfRFJQBiGYUBmoH0/",
    "1174": "cAPAA1YAg6x4txXAlWsJmedt0783dSrazgnhv/WFBR8KfTpADZ+eMI+vwj+st4JAGrerPxF7hj9atkQ/",
    "1409": "ZABAAVgAsIw6ZhbA4biKOyVa1L/d32jBAGrrv1qH/MmC1ENA5Hm8MkYvwD9dya1AGRexPxt4xT+i/X8/"
  },
  "sat9": {
    "0": "3gPUA1QA+INHNxXABWLBsABW2r+oRIVNdTfgv3dPxNEh/EFACJDJR1tusD/Ra3dANpQ3QIQkP0Bf7H8/",
    "1218": "rAN6A1AAz1IRBhzA86ws/Gb90b8CJtVgYHjjv//km4qME0RAG/TIxF9Uuz+UyZ9ASfrYP7NUBEArrH8/",
    "2437": "SANmA1cAoBFjbRvAcpAo8CqG0r8D90jOxNvjv6LnViJaBkRA3h/1XHuguz8IrqFAZCLYP/jqA0DBv38/",
    "3655": "ngL+AVcAH+5iFB7AwkiurVKNz7881ckpZ+jnv6j2FpPVXUhAAyMJjpQAuT+CKq5AgnLNP0C/DUCgY34/",
    "4874": "/gGyAlAAqTHRcxvAjw/SZ59Q0r/AeVqG0bXmv2Z/u4/QokVA5ycYQQuwvj9xvrJAqnPBP4mE/j8On38/",
    "6092": "aAE6Ak4AuXdSBRvA15VaVp970r/5A3nqZFbov/ZKrVc2gkZAvAT7fMNyvj/BS7lAG/e6PzCGAEDSp38/",
    "7311": "jAD0AU8Aww3geg7AJ+cNgYOF4r9EgzNL/Gnov8EZFTMoikRAJ83A46B4jb/4i3JAl5ReQADXc0Dpn38/"
  },
  "sat11": {
    "0": "3gPUA04A3jdP/RnABvbDEi0f17+imv8K7v/gv7xFHpV/cEZA71rVYR8Tqj9nK5VAlPxIQAbrUEAu2H8/",
    "909": "UgOiA1MAMzQNxiDAwIeSYRbLz7+7IQE8DCzkv7MZ5Hznu0hAtXxiJ6yiuT9yBsVAlu3ZP4ixBEBfqH8/",
    "1819": "0ALUA08AkgWx5h/ATBg+F0M/0b81cugY5Azkv4s43MUNxEdAT9eZGsHSuT+mxMZAJujbPwbxAkCs538/",
    "2728": "YgKQAVMA5aEouiHAC5gMg4Ofy78cdOoKeGPpv5UTQm2HUk9ApgKwz6Ndsj/B7MtA9XXmP2QUH0AQnX4/",
    "3638": "9AGoAlcAeKc2DSDAp3ghhX2E0L/HmoLMFO3mvyE94GT9g0pA/ylmTtLnuD8J589A5xLYP901CkDlsX8/",
    "4547": "fAFuAFUAGcS3nB/AVcPk2YNiz7+vbo18Awntv+9jTOlGOlFA9gi1RiqAlz80w75AuKcXQCJgUkBBAH4/",
    "5457": "vgBkAFIAqC8+HyHALSAMrYYIzb/l3sIdRELvv1/IDh0nqVJAL2mKUZ56nj9sFexAmyTiP2XSLkCVfX4/"
  },
  "sat13": {
    "0": "3gPUA1QAUgrhqh7AkQuifpqt1L/I3buVrpnhv9J/NhJf5kpA1Xd/euPrpT9wHq5A+PFVQI0zXkC9z38/",
    "788": "egNEAlgAs8bvyCTA4eMoVSR5yL8a7l3KORfnv4rJFo3ROlFACetjdQBmsj9yPtxADfj1P5kqH0Bm734/",
    "1576": "DAO8AlQAras5myPAareZxrEmy7+SIJWIaTHmvxDQ/ViC909AQ3weG3FNtD/TEeBAH/zvP+1+FkBbd38/",
    "2365": "qALgAV4ApGZuDCTAm6mwN3+byb/jX/I+sG/ovwuR6U4cslFAYukeh4kwsT8Z5+JAOTT4P06PI0AcEX8/",
    "3153": "OgLgAVcA578oRiPAxwt5ZVo5y7+dxUVawJ3ovyng7Nb1XlFAFFidvI5KsT+vIeZAcxf5P50CI0A9VH8/",
    "3941": "uAHCAVcAZrZOeiLAm6qfB3UCzb8HFuHbTjTpv3Ufjz1ES1FAsTvk5OjCsD+gb+pARnn8P0sIJUD0h38/",
    "4730": "qgCUAlgApxKZ3x3AawSaEYcX1b9eUvsvkunnv8yWe1x1z01AalxZBtQKrz/RU+RAsggeQOlHNEDgz38/"
  },
  "sat15": {
    "0": "3gPUA1MA+zn5FyHAVGKw0Gui07+CEQiqvdrhv4y05QJrWk9A+ma/JsvgoT8j5MBAWo9wQBHAd0DJy38/",
    "579": "ogOAAlQAVQOJ8ibA25tSXJ4Xx7/8xsu2wJPmv+GGB9yjM1NAewpPZT7isD+5Q/JAeRYCQEVkI0D4PH8/",
    "1159": "UgPMAUEABt/wrSfAlKf2iueXxb9dOKEp9Yrov+7ifokzHlVABkpcI3ssrT8D1fVAaC8FQDOJLkDAuX4/",
    "1738": "AgPCAUIA3h2BJifA2jmNLudaxr8JgQfTPb3ov2IQWlq5+1RAgojBNi3zrD8ua/hAGJEFQEbNLkAd5H4/",
    "2318": "qALQAkEAypG7UCXAa+DMWphQyr84LDzQHGPmv9HT/zRnGlJA9BKV+vJwsj8jBP5AOZL8P3UJG0AtuH8/",
    "2897": "RAL0AW8AiAx4kCXAf/L3LUg1yb9fGAeySofov5Z1uvrp5FNAFD42+xkurz96QQBBRv4DQHs4KUCdcH8/",
    "3477": "aAH+AWgAbs4nQyTAYSg9vg35y79ewEZsAgnpv+zTGz2UYlNA7cQTUsuksD+QQQdBGwIAQB+hI0CmwH8/"
  },
  "sat17": {
    "0": "3gPUA14Ag72z1yTAFp1IbkWYz79pv6gcMNLiv6zuS+x18VFA2h/yspAhpD894ehAHd5IQDCOVEDe1n8/",
    "321": "rAP+AUMAoSMRBSvAYRrQkpomw79vTxLMl1Tov1zy+9EcAlhAxQbyEFijrT8DjghBNjAEQFtzLEAvmn4/",
    "643": "cAPqAVoAvg9D0SrA5aFx+uNaw78yPmrc7KLovw6KU/4WK1hAuu2Vp85rrT/vLwpB/K0DQDWnLEDMon4/",
    "965": "KgMCA0MAoAjY+SfARF+DqgPVx7+fn1EBSNzlv9O9dfx3RVRAZboq19a+sD84XQhBLLYEQL0UIEBkwn8/",
    "1287": "5AJiAk0AqLMJUSjACZGH39/gxr+kmJf7/k/nvzkuKBFys1VAZf0Guaqtrj+5bQlBKd8HQI71KED1hn8/",
    "1609": "igLMAWkA42+4ZCnAHXbwTwwSxb+m1S9m9EXpv8ymvFHP51dA1FRvEhOQrT//DRBBseABQCr+KkBzCn8/",
    "1931": "uAESAlYAjJigZSfAzWn3o209yL+SHTIfheXov3Hl6GS7U1ZASTzx7D1QsD+2rBVB5hn+P0AvI0Cbn38/"
  },
  "sat58": {
    "0": "3gPUA7Mzh88m8CrAuyJfHxoRy78JT3omSzXVPyXwHzTVK1lAqJAmctOvkj8E8xRBKLJ1QIoNiUB7uUI9",
    "7": "1AO2Aw2lQ7LRYSrAbKLAnG/oy79f0Zl3hS3VP6r6sMj6QVlAs3L1TgRGkT/0phFBFkKCQJDykEDQnTk9",
    "14": "wAPKA7G3KNgXoCrAnYYIrUOpy78QGJb3NEXVP5Y1M/vFP1lAdFjOO2P7kT+vghRBuKR8QFyyjECX7UU9",
    "21": "rAPUAww7p5F7ryrAGq9DHhKvy79PHNq6XVrVP6lxdf05RFlA/hU2+RU6kj8kIRZBu/x5QD43i0DQyk49",
    "28": "mAPeA0Y3efd5ryrA9IvxZprSy7/jR7DBqm7VPw3F50fqRllA7FspYIxOkj8PbxdBx/94QKCXikC4MVc9",
    "35": "hAPUAwg67ekibyrAY082dsdKzL8lgvRgD3zVP8peVPFSWFlAgNFqPuW6kT8H1RZBWfR+QCO6jUDC8lg9",
    "43": "XAPeA8hyfL5YRCrAecleB+vWzL/7mch8L6bVPwpHMzR0ZllAI2bozetukT/JSBhBBe6AQEkTj0BUTmc9"
  },
  "sat47": {
    "0": "3gNSA8rsmBYg7zbAxuelQV0Hw78f/bicwgrlv4F89Og8xmpAUYIFVBkZiD/t0XNBx5q6QGzNv0Dl2H8/",
    "23": "tgMMAzqd7gP2DTfAWOQLsfySwr+iwqe4Dprlv9TxdTznaGtA7N5THkcgiD/tFHVBfRu5QMKiv0B61n8/",
    "46": "mANcA+4cv0bIgzbAvGvMRyPPw7/zIR6oVRHlv6zOJQxxrWpA+Cvf+cuEhz+b+HVB/Pu+QCrMw0Dj3H8/",
    "69": "egNwAxdt15poyDfApcAqNKFawb/MD6rq5Fjlv2jUZUi0kWpAODV24+r6kD9FrINBSKWSQNbLmECz0H8/",
    "92": "XAN6A1lScTT1jTnAJ+Kr3uW3u78Vd2c2utnlvzVD8yFEz2pAvthXJQucoD+uF49BSks6QBd4TkBg+X8/",
    "115": "NAOsA8kC/tEqrjjAba1S7YDDvr8o5+QqNGjlvwGv+lvEJGpAMgoSRjxBmz/BgY1BcT1VQNzZZEBG3n8/",
    "139": "vALeAyKbW+65ujjAr6yS2LHivb9H4KY5S2/lv4TVi8nQ1mlAz2KhH6jNoT9UTJVBrr8zQF+vREDH/n8/"
  },
  "sat43": {
    "0": "3gM+Aw4Bp7TZ1jTAmtR/JPQAxb8CBPpAbeDkv4AIWYMOlWhAGwpDpb3shj8zFV1BZ8jGQJviy0C72n8/",
    "16": "wANcA1AAK2czPDbA/ppfDJk7wr/l7+Dl2S7lv1Hnz9AFa2hAYnjEmkzFkD8FiG9BLgmWQBBYnEDozH8/",
    "33": "jgO2A+ojwVTp/zTAUxDfXGsSxb+EOItUI3rkv3qTVcgHsGdAxPoCtE9qiz/eZmpBbtCvQLlws0AN3H8/",
    "50": "XAOsA8osmicI8TTAUSf8fX4ixb9E+Bj3AKjkv5Gp4yvIwmdA+SznDDwHjD/0hW1BcEWtQBcYsUCA3H8/",
    "67": "SAO2AwGrL1VCojXA1b4KiyyQw78YEuLaMNXkv5vWG8uEs2dAz4LBz81KkT/qX3dBI5GUQI4+mUC41X8/",
    "84": "KgPeA22158sqwjTAIIa6KBOuxb8JH4wIknvkv6HNHQTFZmdAfRLBHbzijD/ntXFBj0SqQL1XrUCa338/",
    "101": "5ALeAzM12ruZ7TbA1M0A/h5OwL9vDqNejTXlv0tjvVachGdAetSccshLoD9Em4hB1GVAQM3gT0DE838/"
  },
  "sat45": {
    "0": "3gM+A4xSMOxDSDbAZUqcJ8Iyw7+w7bJsXSHlv4C8jiLryGlAdbmc8/pNiT/TEGxBbaS1QH1Pu0DV1X8/",
    "19": "rAOEA/Byvao5yzbAFO45Nz5Pwr90xas/zv/kv3UxHEMNPGlAdfFVOA0GkD+YD3lBcySaQGOWn0B50X8/",
    "38": "mAM0A53fGKcleTfAO5rS/hHLwL8BKfjcC7Tlv/qJ5iQY+GlAGUtab9Jckj9yQX5BaPmKQCSdkkBwyn8/",
    "57": "egOYA5PQ19JNizXA/rFAi1npxL+5zPUpUrPkv1fYoDdMCmlAz7+tdsryiD92xHBBZkC6QNkSvkDQ3n8/",
    "76": "ZgOEAyd/em0XzjfACYRPexoQwL/i3HxH/3Llv97Y2431UGlA9iW4hAYhmD/rOYVBjx1oQC6Bd0D00X8/",
    "95": "SAO2A6L7JFZrUTfAzjroTOgPwb9ACDKwcxzlv0GVRq1b3GhAuJ1Wbs5Wlj+/GoVBpbx1QAkqgUA80n8/",
    "114": "7gLeA2bPLpcIGDjAv6WR3GVHvr/3e6F38FPlv7uiP2EovGhAmUWbd3MHoj+Z4Y5BG+YyQAERRECF/n8/"
  },
  "sat14": {
    "0": "3gMMA1UALPxqWSPA/5P+GbDnx7+/asNTBb/jv2/Yux9bjktAi/AIbqj6uD/H889APsPXP2mstT9wUVs/",
    "44": "rANIA1QAKSiN7yLAI7uKILOiyL9vdcYSBWDjv0EkrsDklUpAKh32u41auj+AMtJAoWjPP5e8qj9ZNVU/",
    "89": "jgOEA1UAMisAxiLAGsR+3Hu6yb/r96RuUCjjvwXitYEtYUpApJb/Lzgguj+EWdVAGBfVP6okrj+V/Fc/",
    "133": "egOEA1YA8zrs4yLAiFeDlOFuyr/zGOw7qGHjv6COtfR5HUtA0jazHKi3uD8TJ9hACRzjP0q4vD+LA2E/",
    "178": "ZgN6A1YARx2AtSLAcIOuL6a+yb+2pi3L+FHjv9etlubEZ0pA1U+t3ODBuj/kTddAxJnRP+sPqz+jgVc/",
    "222": "SAO2A1MAlfq6myLAyJgjw9Qhy7+1tHj3VS7jv8t0SOmvfkpAxf39R/mzuT83/dpAsondPx4KtT9Ny10/",
    "267": "AgPUA1MAIxKKMyLAN12iyb4Qy7/jB3DXNAHjv7CoalDAY0lACo0DN72tvD85Fd1A3OnIP9Pwnj9kplI/"
  },
  "sat12": {
    "0": "3gPQAlIAKyeSNBXAkdtxmaAM3L8+WEAv8GDgv9/JmAmDZkpA6X0sDKeptj9CWGhAaHakQJGkqUDmnH8/",
    "80": "1AOaAVAAlk4a9BPAdBRKYZ982b9lBL6yiCbiv5A1bMsvukxAN8ayVLP18D+MVEdAXVySQNKgn0DGpX4/",
    "160": "mANSA1QAcOjRmCDAsg/Ni8lJzL96Toj41SXjvwwDjHXI9kZAqHfwSREyuz9YLLtA60DVP6VlsT9ng1w/",
    "240": "cAOiA1YAPjbWVyDADdGasCvczb81lBGqVNPiv8pEvQPdk0ZAgINGA2Mfuz/FML5A5QjaP2U2sz8LDl4/",
    "320": "XAM+A1UAsTgrbyDAmFP5eYjby78PWJFsGlXjvyTFg+Y/nkZA8RNPHpQkvT+pwbxAiifHP8zboz/46lU/",
    "400": "NAPUA1QAhdSlBSDAdpkCcchIzr9tehkfYpniv+DTL17wvEVAsf+dDW89vT9qesBAV2nMP4BXoz+fEVY/",
    "480": "5ALUA1UAHwIIkB/A/fy+t30rzr/C57seVrniv7oWKtYBQ0VAXuDolD/Kvz/UVcNANte9P+yplD8iF08/"
  },
  "sat19": {
    "0": "3gN2AlMAwn0SeCPA60cvB1iY0b86woCd8NTjvwPFeuLNcFZA/8O3BwL5kz9HfslA7X6vQJbvt0A8nH8/",
    "151": "wAPkAl4AcdKgEyvAehhiIarzxL+WV7eQrPblv39/B9dILFdAiLzWHGm/rT8A+w9BRM8LQNbHKEDLpn8/",
    "302": "ogPgAT0APY1gly3A+E0mT4Sywb9DSWpl8szovzIcF7GmQFtAqYbQdIHCqj+XkBRB/mEJQOnxMkDqnX4/",
    "454": "cANEAmAA2IOmHizAHv0m7YZgw7/GcKqYc7Hnv2xDqNH+UFlAhiBfd7DarD/pQRRB09QIQIPaLECZLn8/",
    "605": "NAPQAsXSZ9rTfirATjNxnoW5xb9+CBYd/GHmv2yw2bcmOVdAOtl29Fg8rj/WERRB5FQKQI9tJ0Dstn8/",
    "756": "+AL0AWoHefT6DCzA9pV3i3JWw7/40LERl7vov034nrcbTlpA3YqxlM69qz9LexhBrx8IQMN9L0BjFH8/",
    "908": "RAI6Ai2LQbVyNyrAWdfBAZbOxb+URjpGT0bovwrMt3t9xVhA7efDsvTsrT9CZR1BLToGQCTxKEDqk38/"
  },
  "sat6": {
    "0": "3gP+AWAAbkeMSAnAmqJ4Sk1o4L847lQYzPfev+8d9XKxzzlAQSktFAydtT+wOQdAdCoyQJUuRkDViX0/",
    "69": "1AOgAF8Axb5HkgTAuZBQP2ES37/p+lu7g9fgvzZDy0/VBjtApcAC2xkSBUBRlAZA3w/xPz6SJEAevnU/",
    "139": "tgN4AFIAfiYKjgfAFzgYgXmo3L+2OaB68z/iv/z4FsSoejxAvKpW0rDq9j97xRJAmDAMQFFwPEB+Gnc/",
    "209": "UgNIA08A9f/llhDAdIinrHzX179caDPWARHhv4H7G//NlzRArluEGDPPxT9Di0lAYfCqP26YjT8EVFQ/",
    "279": "PgOyAlUAGf7n+xDAMOMX15iy1b/hzz086e/hv1TPMa+Q4DRACDB4Esu4xT/Sw0dAaQebP6ZWhD+XZko/",
    "349": "bgAwAlgAccqYmwzATJjtZ+hU4L9sgzp0Ipjov02JSqinbDlAokAa6b3HxD+rP2tAXljLP5/s1j8AAIA/",
    "419": "ZADwAFEAHpd17ArAQxIpkp2x4L907l53Sq3rv66+hcRaAj1AXMIl5TEiuD85x1JANjvnP/exFEB2PX8/"
  },
  "sat4": {
    "0": "3gPCAU0APvvD5Pe/ejD1mJ3X5b/OrqtMV8S/v21rNPMxVSBAmTqgZlmZyr8k87U/oSaCP8UytT+MPnM+",
    "6": "3gOGAWAAkLYfbvi/Or9M/I1q5b+TXqeyZT3CvxOgOC+VKyFAGDrbmgZIzr9/Urw/AeeHPw3SwD/k7oM+",
    "13": "1AN8AVAAAVYuafi/dldRwypb5b9CLScoLk/Cv9IplT2TGiFA904tWBaizb/Ke7w/1gGGP/xrvz8nGYE+",
    "20": "ygNoAUIADIs9fPi/tKNqN2U05b/N05+p8K/CvzpZZRpkJiFAaUbkQtxXzb9Vxb0/ZJmEP69wvz8UmX4+",
    "27": "wANKAVAAYPVSpvi/FY/Fwub15L/WJUT9BFXDv7eBtQ+TTCFAq11Y30tizb/7OMA/ioSDP7bHwD83Znw+",
    "34": "rAM2AV0Ag2pzlPi/ZxxJ1zXL5L/dUsDwkOjCv7NlAmjrBSFATo5DPTwDy78RhMA/yt97P421uz90AWs+",
    "41": "mAPwAFMAc2bW8fi/qHyGOt415L9ew/gLN+LDv/Y7g9AvUCFALsDtXh3kyr9DxsY/+oN1PyOHvj/LR2I+"
  },
  "sat10": {
    "0": "3gO+AFEA+m+g1RXAhS6gRbg31b88+PtACarkv6Y7qKLAQUpAKhtuYOhqlj+SEllAF3OHQClnnECOkH0/",
    "374": "jgP0AVUA8eYWphXASJLgN5ff2b928xxD9FLiv7FO6UyXh0dA0tMVnLPh7r+Z3mRAy5eiQLcwrUDcL38/",
    "749": "XAMWA1AA0ZYegBTAlBA6hUfu3b/394UJl8bgv1Eg6hoGjEVAObS1RsWd7b/Ro3BAt0SgQPUApEBGvX8/",
    "1124": "IAN6A1EA2x/WLhvA/drTFyBU0L9niTX8R4/iv5XWTmAgwUFAicpAlrH1wD+3YKNAYxy2P9CHkT8WZ00/",
    "1498": "sgKsA1YA6XEWmhPANLSEb9+O4L8mT5gWjSDhv/3XNncur0RAxRw6JqOz7L/WOH5AX9SbQLTQnEDh8H8/",
    "1873": "/gGsA1MABWup5BLA6PZgQiFz4b/hcqD+2Gviv4lLdZuapURAmRYiyTdr6r/f9YNA0iiWQEsll0As838/",
    "2248": "ZACYA1gAAVzPvRDA7f1R8ike5L8ByhcvJg7mv/zgtAXDlERAFsiGIUDU3L9A4I1AmpmEQHvuhUDF+n8/"
  },
  "sat16": {
    "0": "1APKA0kA0es9TyXAAZHpu2FByb9snQ842STjv0mUaJdzgk9AAjsQ4xtCtD+DNe5A7b4BQFv+2j8hmGk/",
    "13": "tgPAA2oAb7RpSiXAUQHt26IVyr94AjakQ1rjv00m3ovHIVBAdsMPt6y5sj+c/+9AOmcKQACX7j+zunA/",
    "27": "rAOOA2IA9h9iIiXABJZwLV93x78J1CBLq1bjv7CKVFOGgk5ABPceSa8auD8w1uxAvt3dP2jgtT+5x1k/",
    "40": "mAPAA18A3oK3KiXAo1L46iwLyb+t0WTnVk/jvxkKIZ22O09A4X6Y4nuztT95JvFAKrP2PxP0zT/k1GU/",
    "54": "hAPAA2UAcUewASXAd+9OV3ORyL/kw2/Vxz7jv/JRxC2Yjk5AqJKq4HZqtz9OFPFAPAfnPzaCvT+mmV4/",
    "67": "cAPAA2wA2f/s2CTAh4q5a2tJyL9zBkUvdDHjvwfU7PqDCU5AZePSU7KxuD/QBPFA+AfcP4k9sj+dB1k/",
    "81": "PgPeA1EANy0NjiTAgiLzqIyRyL9gNbv/iRDjv7QC49p6Xk1At4EIvlUEuj+VUPNAjAfTP2EjqD8GVVQ/"
  },
  "sat41": {
    "0": "1ANIA+JhJvLWXTTAOnMk72LzxL+zl6wHYd3kv+u8G5t5WmdA4RztF0vqiT8XY1lBRbS3QEP7vEA/1n8/",
    "11": "wAMgA9O9lMr+VDXA4LdWqWnKwr/Tflits3Llv02Bhgj9uWdASqywxgQHkD+MO2NBDLmbQMTMokC9yn8/",
    "23": "ogN6Ay/MKG/IRTTA/iA9Q2JRxb/qel1PobLkv8jPX4Ep/GZA1mSTk0Rfiz/acF5BPYyxQPcTtkCu2H8/",
    "35": "hAOiAwTWggG6/DTAAtA4w/jHw79DzI8FBMPkv53Md8cAuGZA2HTPV6dkkT9oQ2pB/f2UQGT9mUAZ0n8/",
    "46": "ZgPKA6p3wNiVPzXA4abZx1Yww7/ichzajLLkv4wpj5FNcGZAIW1t6QAelD+5SnFBPZKGQM6ti0CS0X8/",
    "58": "IAPeAzCwx85XWTTAtxub+Fhaxb/oVuyXFovkv0U4D+MOSmZAiGOSC2a4kD9q521BOqaaQKNHnkAJ238/",
    "70": "5ALeA9MunG9hDTbAHcsEcRHqwL8TK+8qjSblv8EJUnx9ZGZAsRW/sk5ioD+7f4NBK/dAQPY8UEAr8n8/"
  },
  "sat39": {
    "0": "1AMMA33xRpdZfDPAlsumLYV6xb/OOyvvxx3lv51YSsQ1n2ZAuKHcN0x7iT+Ol01B1Zu7QPrWwUAN038/",
    "6": "ygMqA9EdlpeCrTPAXscI5gguxb+qvVnU5Qblv9E4xQBvaWZAhU+rs59eiz+GplFBFj2yQH4suEAo0n8/",
    "13": "tgNwA+Gd5sSrETTATSE920eFxL86e8QiGM3kvwyXBlZd7WVAjhu550ElkD/YSVpBwnWeQM7ao0Aa0H8/",
    "19": "rAOOA715PSI7dDTABGvrAh6uw7+pxD7/d8fkv8QVnmAhu2VAqpOwzkCZkj/xbmBB0xOPQC+zlEAUzX8/",
    "26": "mAPKAy6H8T/k+TPAIMXrVm/2xL/mkOIgtF3kv64FTe0ZT2VAGSmpZO9VkT/SPV9B+WqXQCiZm0D9038/",
    "32": "jgPAAxDVzFcWfTXAQbEDuA4rwb+Cf/qzTunkv91Be0VvdWVAGtT9kQ0BnT+IJ3BBuKdRQEHIYECw3X8/",
    "39": "ZgPeA6JJqMAbWzXAckmEZ7Bnwb8fwEctk8/kv9z3F5MDP2VAI0+R0XYFnj9wSnNBTk5NQDTBW0A/438/"
  },
  "sat18": {
    "0": "tgM0A0IA/oxV2SfAHxedxGTexL+f+AXkez/kv+ufSvsyH1JA1KNIaNMStj8cGAJBo+3oP2hFxD/EYWE/",
    "9": "rAM+Az0AcqInsSfAElgN127WxL/FRegIjSLkv8W/f1f43lFAulIrPIbEtj/eAgJB9qDiP5NYvT+etV0/",
    "19": "ogOEA2gATS5doifArWXUeVlDxr+nUbxRy+Ljv3AfWdmXAFJAitXKUB/btD9FBwRBOaX3PyKC0D88a2Y/",
    "29": "mAPAA2kAFjvVWyfApMaG2+7Vxr8J63oOyoHjv+9QgLJGkFFAFjMc5tcytT80ggRBASH1PxiCyz89bWM/",
    "39": "hAPUA0IAemTMVyfAuhj5pQG6x7+no6+qBIrjvyz2A/+e0VFA0aDdYGi+sz+r1AVBwF4CQJF62z8Z/Wk/",
    "49": "cAPKA0UAhAM2FifAZrYBeRiqxr/ia6pTuW3jv9PFsqpjKlFAGjARlfzhtj+CHAVBTVjmPxjauz/lw1w/",
    "59": "SAPeA2MAWuNS1ybAxXJbmufQxr+xP7NZaFfjv7NCUvu74FBA5BC18/7ytz+oFgZBbVzePx8Bsz/f+Vg/"
  },
  "sat44": {
    "0": "rAN6Axhm68p4NzjAJ/gm5egquL/YWkpDwVDlvwuETDQWNmdAinng4e3MrT9W5oNBQWoNQGPw8T/Uk2w/",
    "8": "+ALKA6aBOR9MqzfABB9F5PNdu79tPR0gwzblv9iVP/TJQmdA8hy4h71tqj9ce4tBy7gaQIJmBkDTVHQ/",
    "17": "vALKA30Kdq1IVjfA/+T1m05yur8eADUkqiflv9h+xHlnrGZAh18OUPwXsD/4p4xBaMoIQP095j+8yGs/",
    "26": "lALUA1JGxaQJXTfA/+NuxDgQvL+kd7ITlU3lv3rJMaQRMGdA3qwgOuyLqz94Jo9BTIEXQDQPA0DMJ3Q/",
    "35": "YgLeAyrGAJyrNjfAHMzIdjo+vb+Oxb46Kl7lvx0eErYVWGdAQWBncTuaqT8+L5FBBK4eQLD9CkDkSnc/",
    "44": "OgLUA8t2dHfG8jbAim4F1vksu7+BJ9mjlEjlvwmLYba4lGZAC56NvqhTsT/Mn5FBv7EDQKaU2z8CVGs/",
    "53": "6gHeA4IeGCPsujbACACSChPPu78nRhAUnV7lv3ZNZA8nlGZAJqdJLOLbsT9HG5VBjRwCQB0h2D/JK2w/"
  },
  "sat42": {
    "0": "hAN6AyZndQ7uRTfA4eyT6gQoub8ppZ1UdlLlv3PVylPbImZAt4dvwWGXrj9xrYBBEd4LQJEO7z+GpGw/",
    "10": "XAOiAxZ/c0xjCzfAaYvd1jfkub9p721K4x7lv8t6eTx42mVAHBZvPEDPrj8tMoJBc7YLQMxV7T+r32s/",
    "20": "IAPKAzQqCN/T9TbAOu3kMCgFvb948U23uynlv/Tc7mfHeGZAQfYrUW1Ipz9Ab4VB5ownQAKHFECywHg/",
    "30": "2gLUA3DDQ7mVvTbA5fxSwfamvb+prdjCJTblv/Xvnp9YaWZAehN+4Yi0pz/gz4dBCh4mQHgKE0BluHg/",
    "40": "vALKA+0WqAJFdDbAf+rIFrP4ur/Gcdw2Vw/lvzfxBTf4bWVALfUJbiAIsT/kcYdBBSIEQF113D8B3Gg/",
    "50": "igLUA607VQhxbDbAk16cPeUEvL/aZ9ymrC3lvyvISU8+tmVAmny/kmPhrz++CIpBOsMKQMyM6j9VEW4/",
    "60": "TgLeA+gkpoJSQDbAM4BsfrKMvL+VJf7iGDnlv4whGj1DrmVAkpf8TTE+sD9DX4xBvLIJQPky6D/bdG4/"
  },
  "sat40": {
    "0": "egNcAzmLG+/kaTbAGRU8mMpgub+zep4vJG3lv9P/RRoAFGVAjAXJK0pHsD9hj3dBXV4GQN7T5D+5TGo/",
    "10": "PgOiAxw/JSAnNTbAXWdob9Rbu78ENrXICC7lvxyfVGZcA2VAVSUbjQ7MrT/5231Bq+MPQKC39j//em8/",
    "21": "FgPAA5sQwz8wHjbAc6Aoy7K1vb8A7tMNPi/lv8IagWyOZWVAqjGOmI9aqD+154BB3NMjQMTKEEDxNXg/",
    "31": "2gLUAy32LpVK2zXAAmty0NFrv79ER3f98C3lv4Xb1GKHdGVApNA3Hcwlpj8wpYJBJbktQB6oG0C643o/",
    "42": "sgLUA8VIOelHzDXAr7msRswAvr/7pXJVYTDlv9yjp+pkGGVAi678DvMiqz8wQYRBc/YZQMLeBUB8KHU/",
    "52": "igLeA+J6v6/MqzXAwb4OftDWvr8qp5GPsDflv66eD5BqJGVAcHNQasguqj/qroVBRZ8dQJLgCUAwx3Y/",
    "63": "WALUA6meFQ2uZjXACHD2tH2/vL97e+MmxyblvztxDOO9bWRAdOrqcwGosT94boZBOMECQEXB2T+QdGo/"
  },
  "sat48": {
    "0": "NAOEA9Bv67fdlTnAEeGaq8XWt79/ajKuuJDlv4CEOdhml2lA3jsoe4TKrD/Xn5FBiOcQQI2H+T9Sb3A/",
    "6": "FgPKAxbsCyVjSDnA6BR5m1HtuL8dUU2+tCvlv4pbBJdPEGlAe6/J7VpMrD8KLpNBkucSQHEp+z+1iW8/",
    "12": "7gLUA272iqRYQjnADnGI9G2Zur/bZB8Dc0nlvxc7MmfrlWlAfFlKAvC7pz8zbpVBeQ0kQHdTEEBYWHc/",
    "19": "xgLeA1kqak0rFTnAlBNDUCDku78Jfte06FDlv3zAB47TwGlAhSN9gqtXpT8N1JZB984uQCU8HEAHbno/",
    "25": "qALeAyzJimGpBDnAGIwTgyoEu7/Yiqr1B1Llvx5M+vljeGlA9k0Er56zqD93I5hBP5EgQDCQDED+r3Y/",
    "31": "igLeA5JXUfIH5DjAKr5l7S10ur81TNYgOE/lv+NwGksIMmlAWmgwgJGhqz9HGZlBxT4WQA5RAUBjCXM/",
    "38": "RALeA40jAceSgzjAYKGGHTCzub/uGJ0fFkXlv0YP5zv1nmhA2BnGwwPKsD9J75pBfmYFQIyA3j/lXGs/"
  },
  "sat46": {
    "0": "AgNwAyi0kAx4mTjAs7QZWsIpuL+T7/y7yKjlv9pttJKlZ2hAx6W5ZqCorz8zRY5Bz9cIQPGB6T/VU20/",
    "8": "5AKEA+hv4II/bjjAAnCoTKF/uL+5i6z0po7lvzHoJuQaM2hApd0VLUUisD99Y49BO3kHQJHp5T//Smw/",
    "16": "qALUAzZvoo8rPzjAGtujfHwuvL9d7CseIF/lv1jEGshem2hADh0DeziDpz+GVZNBEeIlQB7IEkDO33g/",
    "24": "gALUA1EwEmG5GjjAuk3jqq04u7/3kVoW8VvlvyRh/MhwOWhAdleEsLPnqz8FuZRBoegVQLRJAUDHlnM/",
    "32": "WALUA3zW4UQj6TfAAuXCDwG6ur+DRUfazlflvyFx/CvL6GdAaQKy2IRerz/d1pVBoKgLQA127D9WN28/",
    "40": "MALUA7rk+rF7tTfAL1lt7VZuur+7CtPY9VTlv5AfLaAWpWdA70q3c4EzsT/P8JZBoPgDQI0S3D9ziGs/",
    "49": "1gHeA3fzewLtczfAHgLrMHkTu78+Ou04vW3lv/anQbGyomdA3aJZujflsT/f/ppB9L0BQPdD1z/8R2w/"
  }
};
  // END GENERATED INDEX

  const loaded = new Map();
  const pending = new Map();
  const families = Object.freeze(Object.fromEntries(Object.entries(groups).map(([key, entry]) => [key, entry[1]])));

  function locate(family, index) {
    if (!Object.hasOwn(groups, family) || !Number.isInteger(index) || index < 0 || index >= families[family]) {
      throw new RangeError('Недопустимый номер орбиты.');
    }
    return groups[family][0] + index;
  }

  function unpack(buffer, offset) {
    const m1 = buffer.getUint16(offset, true) / 1000;
    const m2 = buffer.getUint16(offset + 2, true) / 1000;
    const x1 = buffer.getFloat64(offset + 4, true);
    const v1 = buffer.getFloat64(offset + 12, true);
    const v2 = buffer.getFloat64(offset + 20, true);
    const period = buffer.getFloat64(offset + 28, true);
    const rotation = buffer.getFloat64(offset + 36, true);
    const extent = buffer.getFloat32(offset + 44, true);
    const pairDistances = [48, 52, 56].map(i => buffer.getFloat32(offset + i, true));
    return {
      masses: [m1, m2, 1], positions: [[x1, 0], [1, 0], [0, 0]],
      velocities: [[0, v1], [0, v2], [0, -(m1 * v1 + m2 * v2)]],
      period, rotation, extent, pairDistances, minDistance: Math.min(...pairDistances)
    };
  }

  function get(family, index) {
    const row = locate(family, index);
    const block = loaded.get(Math.floor(row / blockSize));
    if (block) return unpack(block, (row % blockSize) * rowBytes);
    const sample = examples[family][index];
    if (!sample) throw new Error('Эта орбита ещё не загружена.');
    const bytes = Uint8Array.from(atob(sample), c => c.charCodeAt(0));
    return unpack(new DataView(bytes.buffer), 0);
  }

  function available(family) {
    locate(family, 0);
    const [first, count] = groups[family];
    const ids = new Set(Object.keys(examples[family]).map(Number));
    for (const block of loaded.keys()) {
      const from = Math.max(first, block * blockSize);
      const to = Math.min(first + count, (block + 1) * blockSize);
      for (let row = from; row < to; row++) ids.add(row - first);
    }
    return [...ids];
  }

  async function readColumns(file) {
    if (!base && typeof require === 'function') {
      const path = require('node:path').join(__dirname, 'catalog', file);
      return require('node:fs/promises').readFile(path);
    }
    const response = await fetch(new URL('catalog/' + file, base));
    if (!response.ok) throw new Error('Не удалось загрузить орбиту.');
    return new Uint8Array(await response.arrayBuffer());
  }

  async function readBlock(block) {
    const [file, count] = files[block];
    let columns = await readColumns(file);
    // A host may serve .gz as a gzip file or transparently decode it as HTTP content.
    if (columns[0] === 0x1f && columns[1] === 0x8b) {
      const stream = new Blob([columns]).stream().pipeThrough(new DecompressionStream('gzip'));
      columns = new Uint8Array(await new Response(stream).arrayBuffer());
    }
    if (columns.length !== count * rowBytes) throw new Error('Неполные данные орбиты.');
    // Adjacent records share high bytes. Column-major byte storage compresses them together.
    const rows = new Uint8Array(columns.length);
    for (let byte = 0; byte < rowBytes; byte++) {
      const column = byte * count;
      for (let row = 0; row < count; row++) rows[row * rowBytes + byte] = columns[column + row];
    }
    loaded.set(block, new DataView(rows.buffer));
  }

  async function load(family, index) {
    const row = locate(family, index);
    const block = Math.floor(row / blockSize);
    if (!loaded.has(block) && !examples[family][index]) {
      if (!pending.has(block)) pending.set(block, readBlock(block).finally(() => pending.delete(block)));
      await pending.get(block);
    }
    return get(family, index);
  }

  globalThis.OrbitaCatalog = {families, get, load, available};
})();
